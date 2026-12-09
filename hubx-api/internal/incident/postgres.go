package incident

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
	"time"

	"hubx-api/internal/shipment"
)

//go:generate go tool mockgen -source=postgres.go -destination=mocks/postgres_mock.go -package=mocks

const (
	lockShipmentSQL = `SELECT stage, assigned_partner_id FROM shipments WHERE id = $1 FOR SHARE`

	insertIncidentSQL = `INSERT INTO incidents (shipment_id, author_id, description)
		VALUES ($1, $2, $3) RETURNING reported_at`

	authorSQL = `SELECT name, role FROM users WHERE id = $1`
)

// DB is the injectable database handle used by the PostgreSQL repository.
type DB interface {
	BeginTx(ctx context.Context, opts *sql.TxOptions) (Tx, error)
}

// Tx is the transactional handle used to lock the shipment and insert the incident.
type Tx interface {
	QueryRowContext(ctx context.Context, query string, args ...any) Row
	Commit() error
	Rollback() error
}

// Row is the single-row result of QueryRowContext.
type Row interface {
	Scan(dest ...any) error
}

type sqlDB struct {
	db *sql.DB
}

// NewDB adapts a *sql.DB to the injectable DB interface.
func NewDB(db *sql.DB) DB {
	return sqlDB{db: db}
}

func (d sqlDB) BeginTx(ctx context.Context, opts *sql.TxOptions) (Tx, error) {
	tx, err := d.db.BeginTx(ctx, opts)
	if err != nil {
		return nil, err
	}
	return sqlTx{tx: tx}, nil
}

type sqlTx struct {
	tx *sql.Tx
}

func (t sqlTx) QueryRowContext(ctx context.Context, query string, args ...any) Row {
	return t.tx.QueryRowContext(ctx, query, args...)
}

func (t sqlTx) Commit() error   { return t.tx.Commit() }
func (t sqlTx) Rollback() error { return t.tx.Rollback() }

type postgresRepository struct {
	db DB
}

var _ Repository = (*postgresRepository)(nil)

// NewPostgresRepository returns the insert-only Repository backed by db.
func NewPostgresRepository(db DB) Repository {
	return &postgresRepository{db: db}
}

// Record locks the shipment row FOR SHARE (so it cannot become Delivered or be
// reassigned until commit), re-checks the partner and the stage, inserts the
// incident and reads the author, all in one transaction. It never writes shipments.
func (r *postgresRepository) Record(ctx context.Context, in NewIncident) (Incident, error) {
	tx, err := r.db.BeginTx(ctx, nil)
	if err != nil {
		return Incident{}, fmt.Errorf("begin incident transaction: %w", err)
	}
	committed := false
	defer func() {
		if !committed {
			_ = tx.Rollback()
		}
	}()

	var stage string
	var assigned sql.NullString
	if err := tx.QueryRowContext(ctx, lockShipmentSQL, in.ShipmentID).Scan(&stage, &assigned); err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			return Incident{}, ErrNotResponsible
		}
		return Incident{}, fmt.Errorf("lock shipment: %w", err)
	}
	if !assigned.Valid || assigned.String != in.AuthorID {
		return Incident{}, ErrNotResponsible
	}
	if shipment.Stage(stage) == shipment.StageDelivered {
		return Incident{}, ErrShipmentDelivered
	}
	if !acceptsIncidents(shipment.Stage(stage)) {
		return Incident{}, ErrNotResponsible
	}

	var reportedAt time.Time
	if err := tx.QueryRowContext(ctx, insertIncidentSQL, in.ShipmentID, in.AuthorID, in.Description).Scan(&reportedAt); err != nil {
		return Incident{}, fmt.Errorf("insert incident: %w", err)
	}

	author := Author{ID: in.AuthorID}
	if err := tx.QueryRowContext(ctx, authorSQL, in.AuthorID).Scan(&author.Name, &author.Role); err != nil {
		return Incident{}, fmt.Errorf("read author: %w", err)
	}

	if err := tx.Commit(); err != nil {
		return Incident{}, fmt.Errorf("commit incident transaction: %w", err)
	}
	committed = true

	return Incident{
		Description: in.Description,
		Author:      author,
		ReportedAt:  reportedAt.UTC(),
		Stage:       stage,
	}, nil
}
