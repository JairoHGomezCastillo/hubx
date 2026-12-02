package test

import (
	"context"
	"errors"
	"reflect"
	"testing"
	"time"

	"go.uber.org/mock/gomock"

	"hubx-api/internal/shipment"
	"hubx-api/internal/shipment/mocks"
)

var operator = shipment.Principal{UserID: "operator-1", Role: shipment.RoleOperator}

func stageRows(n int) []shipment.StageShipment {
	rows := make([]shipment.StageShipment, n)
	for i := range rows {
		rows[i] = shipment.StageShipment{
			Code:        "HBX-" + stringID(i),
			Stage:       shipment.StageInFlight,
			Origin:      "BOG",
			Destination: "MIA",
			Flight:      "AV-1",
			WeightKg:    "120.0",
			CreatedAt:   time.Date(2026, 12, 2, 10, 0, 0, 0, time.UTC),
		}
	}
	return rows
}

func TestHU06_StageLister_RoleBeforeStageAndOffset(t *testing.T) {
	for _, role := range []shipment.Role{shipment.RoleGroundPartner, shipment.RoleCustomer} {
		ctrl := gomock.NewController(t)
		repo := mocks.NewMockStageListRepository(ctrl)
		lister := shipment.NewStageLister(repo)

		_, err := lister.List(context.Background(), shipment.Principal{UserID: "u", Role: role}, "bogus", -1)
		if !errors.Is(err, shipment.ErrNoPermission) {
			t.Fatalf("role %s: error = %v, want ErrNoPermission", role, err)
		}
	}
}

func TestHU06_StageLister_StageValidation(t *testing.T) {
	tests := []struct {
		name  string
		stage string
		valid bool
	}{
		{"Created", "Created", true},
		{"In flight", "In flight", true},
		{"At destination airport", "At destination airport", true},
		{"Assigned to partner", "Assigned to partner", true},
		{"Out for delivery", "Out for delivery", true},
		{"Delivered", "Delivered", true},
		{"empty", "", false},
		{"lowercase", "created", false},
		{"trailing space", "Created ", false},
		{"unknown", "Lost", false},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			ctrl := gomock.NewController(t)
			repo := mocks.NewMockStageListRepository(ctrl)
			if tt.valid {
				repo.EXPECT().ListByStage(gomock.Any(), shipment.Stage(tt.stage), 21, 0).Return(nil, nil)
			}
			_, err := shipment.NewStageLister(repo).List(context.Background(), operator, tt.stage, 0)
			if tt.valid && err != nil {
				t.Fatalf("unexpected error: %v", err)
			}
			if !tt.valid && !errors.Is(err, shipment.ErrUnknownStage) {
				t.Fatalf("error = %v, want ErrUnknownStage", err)
			}
		})
	}
}

func TestHU06_StageLister_StageBeforeOffset(t *testing.T) {
	ctrl := gomock.NewController(t)
	repo := mocks.NewMockStageListRepository(ctrl)
	_, err := shipment.NewStageLister(repo).List(context.Background(), operator, "bogus", -1)
	if !errors.Is(err, shipment.ErrUnknownStage) {
		t.Fatalf("error = %v, want ErrUnknownStage", err)
	}
}

func TestHU06_StageLister_OffsetBounds(t *testing.T) {
	tests := []struct {
		offset  int
		wantErr bool
	}{
		{0, false}, {100000, false}, {-1, true}, {100001, true},
	}
	for _, tt := range tests {
		ctrl := gomock.NewController(t)
		repo := mocks.NewMockStageListRepository(ctrl)
		if !tt.wantErr {
			repo.EXPECT().ListByStage(gomock.Any(), shipment.StageCreated, 21, tt.offset).Return(nil, nil)
		}
		_, err := shipment.NewStageLister(repo).List(context.Background(), operator, "Created", tt.offset)
		if tt.wantErr && !errors.Is(err, shipment.ErrInvalidOffset) {
			t.Fatalf("offset %d: error = %v, want ErrInvalidOffset", tt.offset, err)
		}
		if !tt.wantErr && err != nil {
			t.Fatalf("offset %d: unexpected error %v", tt.offset, err)
		}
	}
}

func TestHU06_StageLister_EmptyPage(t *testing.T) {
	ctrl := gomock.NewController(t)
	repo := mocks.NewMockStageListRepository(ctrl)
	repo.EXPECT().ListByStage(gomock.Any(), shipment.StageDelivered, 21, 40).Return([]shipment.StageShipment{}, nil)

	page, err := shipment.NewStageLister(repo).List(context.Background(), operator, "Delivered", 40)
	if err != nil {
		t.Fatalf("unexpected error: %v", err)
	}
	if page.Stage != shipment.StageDelivered {
		t.Errorf("stage = %q", page.Stage)
	}
	if page.Shipments == nil || len(page.Shipments) != 0 {
		t.Errorf("shipments = %v, want empty non-nil", page.Shipments)
	}
	if page.NextOffset != nil {
		t.Errorf("nextOffset = %v, want nil", *page.NextOffset)
	}
	if page.Message == nil || *page.Message != "There are no shipments in that stage" {
		t.Errorf("message = %v", page.Message)
	}
}

func TestHU06_StageLister_Paging(t *testing.T) {
	tests := []struct {
		name      string
		rows      int
		offset    int
		wantCount int
		wantNext  *int
	}{
		{"one shipment", 1, 0, 1, nil},
		{"exactly 20", 20, 0, 20, nil},
		{"21 rows has next", 21, 0, 20, intPtr(20)},
		{"21 rows from 20", 21, 20, 20, intPtr(40)},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			ctrl := gomock.NewController(t)
			repo := mocks.NewMockStageListRepository(ctrl)
			rows := stageRows(tt.rows)
			repo.EXPECT().ListByStage(gomock.Any(), shipment.StageInFlight, 21, tt.offset).Return(rows, nil)

			page, err := shipment.NewStageLister(repo).List(context.Background(), operator, "In flight", tt.offset)
			if err != nil {
				t.Fatalf("unexpected error: %v", err)
			}
			if len(page.Shipments) != tt.wantCount {
				t.Errorf("count = %d, want %d", len(page.Shipments), tt.wantCount)
			}
			if !reflect.DeepEqual(page.NextOffset, tt.wantNext) {
				t.Errorf("nextOffset = %v, want %v", page.NextOffset, tt.wantNext)
			}
			if page.Message != nil {
				t.Errorf("message = %v, want nil", *page.Message)
			}
			if !reflect.DeepEqual(page.Shipments, rows[:tt.wantCount]) {
				t.Errorf("shipments order or content changed")
			}
		})
	}
}

func TestHU06_StageLister_RepositoryError(t *testing.T) {
	ctrl := gomock.NewController(t)
	repo := mocks.NewMockStageListRepository(ctrl)
	boom := errors.New("db down")
	repo.EXPECT().ListByStage(gomock.Any(), shipment.StageCreated, 21, 0).Return(nil, boom)

	_, err := shipment.NewStageLister(repo).List(context.Background(), operator, "Created", 0)
	if !errors.Is(err, boom) {
		t.Fatalf("error = %v, want repository error", err)
	}
}

func TestHU06_ValidStages_JourneyOrder(t *testing.T) {
	want := []shipment.Stage{
		shipment.StageCreated, shipment.StageInFlight, shipment.StageAtDestinationAirport,
		shipment.StageAssignedToPartner, shipment.StageOutForDelivery, shipment.StageDelivered,
	}
	if !reflect.DeepEqual(shipment.JourneyStages(), want) {
		t.Fatalf("JourneyStages() = %v, want %v", shipment.JourneyStages(), want)
	}
}
