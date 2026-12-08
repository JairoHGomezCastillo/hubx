package test

import (
	"context"
	"database/sql"
	"errors"
	"strings"
	"testing"
	"time"

	"go.uber.org/mock/gomock"

	"hubx-api/internal/incident"
	"hubx-api/internal/incident/mocks"
)

// scanInto makes a mocked Row fill its Scan destinations in order.
func scanInto(row *mocks.MockRow, err error, values ...any) {
	row.EXPECT().Scan(gomock.Any()).DoAndReturn(func(dest ...any) error {
		if err != nil {
			return err
		}
		for i, v := range values {
			switch d := dest[i].(type) {
			case *string:
				*d = v.(string)
			case *sql.NullString:
				*d = v.(sql.NullString)
			case *time.Time:
				*d = v.(time.Time)
			}
		}
		return nil
	})
}

func lockRow(ctrl *gomock.Controller, tx *mocks.MockTx, err error, stage string, partner sql.NullString) {
	row := mocks.NewMockRow(ctrl)
	tx.EXPECT().QueryRowContext(gomock.Any(), gomock.Cond(func(q string) bool {
		return strings.Contains(q, "FROM shipments") && strings.Contains(q, "FOR SHARE")
	}), shipID).Return(row)
	if err != nil {
		scanInto(row, err)
		return
	}
	scanInto(row, nil, stage, partner)
}

func newInput() incident.NewIncident {
	return incident.NewIncident{ShipmentID: shipID, AuthorID: partnerID, Description: "Door closed"}
}

func TestRecord_Success(t *testing.T) {
	ctrl := gomock.NewController(t)
	db := mocks.NewMockDB(ctrl)
	tx := mocks.NewMockTx(ctrl)
	db.EXPECT().BeginTx(gomock.Any(), nil).Return(tx, nil)
	lockRow(ctrl, tx, nil, "Out for delivery", sql.NullString{String: partnerID, Valid: true})

	at := time.Date(2026, 12, 6, 10, 15, 30, 123456000, time.UTC)
	insertRow := mocks.NewMockRow(ctrl)
	tx.EXPECT().QueryRowContext(gomock.Any(), gomock.Cond(func(q string) bool {
		return strings.Contains(q, "INSERT INTO incidents") && strings.Contains(q, "$3") &&
			!strings.Contains(q, "Door closed")
	}), shipID, partnerID, "Door closed").Return(insertRow)
	scanInto(insertRow, nil, at)

	authorRow := mocks.NewMockRow(ctrl)
	tx.EXPECT().QueryRowContext(gomock.Any(), gomock.Cond(func(q string) bool {
		return strings.Contains(q, "FROM users")
	}), partnerID).Return(authorRow)
	scanInto(authorRow, nil, "Transportes Rápido", "ground partner")

	tx.EXPECT().Commit().Return(nil) // no Rollback expected after a commit

	got, err := incident.NewPostgresRepository(db).Record(context.Background(), newInput())
	if err != nil {
		t.Fatalf("unexpected error: %v", err)
	}
	if got.Description != "Door closed" || got.Stage != "Out for delivery" || !got.ReportedAt.Equal(at) ||
		got.Author != (incident.Author{ID: partnerID, Name: "Transportes Rápido", Role: "ground partner"}) {
		t.Fatalf("unexpected incident: %+v", got)
	}
}

func TestRecord_RecheckUnderLock(t *testing.T) {
	tests := []struct {
		name    string
		stage   string
		partner sql.NullString
		want    error
	}{
		{"delivered meanwhile", "Delivered", sql.NullString{String: partnerID, Valid: true}, incident.ErrShipmentDelivered},
		{"reassigned meanwhile", "Out for delivery", sql.NullString{String: otherID, Valid: true}, incident.ErrNotResponsible},
		{"no partner", "Out for delivery", sql.NullString{}, incident.ErrNotResponsible},
		{"stage not accepted", "At destination airport", sql.NullString{String: partnerID, Valid: true}, incident.ErrNotResponsible},
		{"foreign and delivered stays 403", "Delivered", sql.NullString{String: otherID, Valid: true}, incident.ErrNotResponsible},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			ctrl := gomock.NewController(t)
			db := mocks.NewMockDB(ctrl)
			tx := mocks.NewMockTx(ctrl)
			db.EXPECT().BeginTx(gomock.Any(), nil).Return(tx, nil)
			lockRow(ctrl, tx, nil, tt.stage, tt.partner)
			tx.EXPECT().Rollback().Return(nil) // no insert, no commit

			_, err := incident.NewPostgresRepository(db).Record(context.Background(), newInput())
			if !errors.Is(err, tt.want) {
				t.Fatalf("err = %v, want %v", err, tt.want)
			}
		})
	}
}

func TestRecord_Errors(t *testing.T) {
	boom := errors.New("boom")

	t.Run("begin fails", func(t *testing.T) {
		ctrl := gomock.NewController(t)
		db := mocks.NewMockDB(ctrl)
		db.EXPECT().BeginTx(gomock.Any(), nil).Return(nil, boom)
		if _, err := incident.NewPostgresRepository(db).Record(context.Background(), newInput()); !errors.Is(err, boom) {
			t.Fatalf("err = %v", err)
		}
	})

	t.Run("shipment vanished", func(t *testing.T) {
		ctrl := gomock.NewController(t)
		db := mocks.NewMockDB(ctrl)
		tx := mocks.NewMockTx(ctrl)
		db.EXPECT().BeginTx(gomock.Any(), nil).Return(tx, nil)
		lockRow(ctrl, tx, sql.ErrNoRows, "", sql.NullString{})
		tx.EXPECT().Rollback().Return(nil)
		if _, err := incident.NewPostgresRepository(db).Record(context.Background(), newInput()); !errors.Is(err, incident.ErrNotResponsible) {
			t.Fatalf("err = %v", err)
		}
	})

	t.Run("lock query fails", func(t *testing.T) {
		ctrl := gomock.NewController(t)
		db := mocks.NewMockDB(ctrl)
		tx := mocks.NewMockTx(ctrl)
		db.EXPECT().BeginTx(gomock.Any(), nil).Return(tx, nil)
		lockRow(ctrl, tx, boom, "", sql.NullString{})
		tx.EXPECT().Rollback().Return(nil)
		if _, err := incident.NewPostgresRepository(db).Record(context.Background(), newInput()); !errors.Is(err, boom) {
			t.Fatalf("err = %v", err)
		}
	})

	t.Run("insert fails", func(t *testing.T) {
		ctrl := gomock.NewController(t)
		db := mocks.NewMockDB(ctrl)
		tx := mocks.NewMockTx(ctrl)
		db.EXPECT().BeginTx(gomock.Any(), nil).Return(tx, nil)
		lockRow(ctrl, tx, nil, "Assigned to partner", sql.NullString{String: partnerID, Valid: true})
		row := mocks.NewMockRow(ctrl)
		tx.EXPECT().QueryRowContext(gomock.Any(), gomock.Cond(func(q string) bool {
			return strings.Contains(q, "INSERT INTO incidents")
		}), shipID, partnerID, "Door closed").Return(row)
		scanInto(row, boom)
		tx.EXPECT().Rollback().Return(nil)
		if _, err := incident.NewPostgresRepository(db).Record(context.Background(), newInput()); !errors.Is(err, boom) {
			t.Fatalf("err = %v", err)
		}
	})

	t.Run("author read fails", func(t *testing.T) {
		ctrl := gomock.NewController(t)
		db := mocks.NewMockDB(ctrl)
		tx := mocks.NewMockTx(ctrl)
		db.EXPECT().BeginTx(gomock.Any(), nil).Return(tx, nil)
		lockRow(ctrl, tx, nil, "Assigned to partner", sql.NullString{String: partnerID, Valid: true})
		insertRow := mocks.NewMockRow(ctrl)
		tx.EXPECT().QueryRowContext(gomock.Any(), gomock.Cond(func(q string) bool {
			return strings.Contains(q, "INSERT INTO incidents")
		}), shipID, partnerID, "Door closed").Return(insertRow)
		scanInto(insertRow, nil, time.Now())
		authorRow := mocks.NewMockRow(ctrl)
		tx.EXPECT().QueryRowContext(gomock.Any(), gomock.Cond(func(q string) bool {
			return strings.Contains(q, "FROM users")
		}), partnerID).Return(authorRow)
		scanInto(authorRow, boom)
		tx.EXPECT().Rollback().Return(nil)
		if _, err := incident.NewPostgresRepository(db).Record(context.Background(), newInput()); !errors.Is(err, boom) {
			t.Fatalf("err = %v", err)
		}
	})

	t.Run("commit fails", func(t *testing.T) {
		ctrl := gomock.NewController(t)
		db := mocks.NewMockDB(ctrl)
		tx := mocks.NewMockTx(ctrl)
		db.EXPECT().BeginTx(gomock.Any(), nil).Return(tx, nil)
		lockRow(ctrl, tx, nil, "Assigned to partner", sql.NullString{String: partnerID, Valid: true})
		insertRow := mocks.NewMockRow(ctrl)
		tx.EXPECT().QueryRowContext(gomock.Any(), gomock.Cond(func(q string) bool {
			return strings.Contains(q, "INSERT INTO incidents")
		}), shipID, partnerID, "Door closed").Return(insertRow)
		scanInto(insertRow, nil, time.Now())
		authorRow := mocks.NewMockRow(ctrl)
		tx.EXPECT().QueryRowContext(gomock.Any(), gomock.Cond(func(q string) bool {
			return strings.Contains(q, "FROM users")
		}), partnerID).Return(authorRow)
		scanInto(authorRow, nil, "N", "ground partner")
		tx.EXPECT().Commit().Return(boom)
		tx.EXPECT().Rollback().Return(nil)
		if _, err := incident.NewPostgresRepository(db).Record(context.Background(), newInput()); !errors.Is(err, boom) {
			t.Fatalf("err = %v", err)
		}
	})
}
