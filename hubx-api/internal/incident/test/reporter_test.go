package test

import (
	"context"
	"errors"
	"strings"
	"testing"
	"time"

	"go.uber.org/mock/gomock"

	"hubx-api/internal/incident"
	"hubx-api/internal/incident/mocks"
	"hubx-api/internal/shipment"
)

const (
	partnerID = "00000000-0000-4000-8000-000000000002"
	otherID   = "00000000-0000-4000-8000-000000000003"
	shipID    = "11111111-1111-4111-8111-111111111111"
	shipCode  = "HBX-7F3A9C21"
)

func partnerPrincipal() shipment.Principal {
	return shipment.Principal{UserID: partnerID, Role: shipment.RoleGroundPartner}
}

func shipmentAt(stage shipment.Stage, partner *string) *shipment.Shipment {
	return &shipment.Shipment{ID: shipID, Code: shipCode, Stage: stage, AssignedPartnerID: partner}
}

func strPtr(s string) *string { return &s }

func desc(s string) incident.Input { return incident.Input{Description: &s} }

func TestReport_Responsibility(t *testing.T) {
	tests := []struct {
		name      string
		principal shipment.Principal
		lookup    func(l *mocks.MockShipmentLookup)
		in        incident.Input
		want      error
	}{
		{
			name:      "operator is rejected before any lookup",
			principal: shipment.Principal{UserID: "op", Role: shipment.RoleOperator},
			in:        desc("x"),
			want:      incident.ErrNotResponsible,
		},
		{
			name:      "customer is rejected before any lookup",
			principal: shipment.Principal{UserID: "c", Role: shipment.RoleCustomer},
			in:        desc("x"),
			want:      incident.ErrNotResponsible,
		},
		{
			name:      "unknown code",
			principal: partnerPrincipal(),
			lookup: func(l *mocks.MockShipmentLookup) {
				l.EXPECT().FindByCode(gomock.Any(), shipCode).Return(nil, nil)
			},
			in:   desc("x"),
			want: incident.ErrNotResponsible,
		},
		{
			name:      "no assigned partner",
			principal: partnerPrincipal(),
			lookup: func(l *mocks.MockShipmentLookup) {
				l.EXPECT().FindByCode(gomock.Any(), shipCode).Return(shipmentAt(shipment.StageInFlight, nil), nil)
			},
			in:   desc("x"),
			want: incident.ErrNotResponsible,
		},
		{
			name:      "another partner assigned",
			principal: partnerPrincipal(),
			lookup: func(l *mocks.MockShipmentLookup) {
				l.EXPECT().FindByCode(gomock.Any(), shipCode).Return(shipmentAt(shipment.StageOutForDelivery, strPtr(otherID)), nil)
			},
			in:   desc("x"),
			want: incident.ErrNotResponsible,
		},
		{
			name:      "another partner assigned and delivered still 403",
			principal: partnerPrincipal(),
			lookup: func(l *mocks.MockShipmentLookup) {
				l.EXPECT().FindByCode(gomock.Any(), shipCode).Return(shipmentAt(shipment.StageDelivered, strPtr(otherID)), nil)
			},
			in:   desc("x"),
			want: incident.ErrNotResponsible,
		},
		{
			name:      "own shipment delivered",
			principal: partnerPrincipal(),
			lookup: func(l *mocks.MockShipmentLookup) {
				l.EXPECT().FindByCode(gomock.Any(), shipCode).Return(shipmentAt(shipment.StageDelivered, strPtr(partnerID)), nil)
			},
			in:   desc("x"),
			want: incident.ErrShipmentDelivered,
		},
		{
			name:      "delivered wins over an invalid body",
			principal: partnerPrincipal(),
			lookup: func(l *mocks.MockShipmentLookup) {
				l.EXPECT().FindByCode(gomock.Any(), shipCode).Return(shipmentAt(shipment.StageDelivered, strPtr(partnerID)), nil)
			},
			in:   incident.Input{BodyInvalid: true},
			want: incident.ErrShipmentDelivered,
		},
		{
			name:      "not responsible wins over an invalid body",
			principal: partnerPrincipal(),
			lookup: func(l *mocks.MockShipmentLookup) {
				l.EXPECT().FindByCode(gomock.Any(), shipCode).Return(shipmentAt(shipment.StageOutForDelivery, strPtr(otherID)), nil)
			},
			in:   incident.Input{BodyInvalid: true},
			want: incident.ErrNotResponsible,
		},
		{
			name:      "stage outside the accepted ones",
			principal: partnerPrincipal(),
			lookup: func(l *mocks.MockShipmentLookup) {
				l.EXPECT().FindByCode(gomock.Any(), shipCode).Return(shipmentAt(shipment.StageAtDestinationAirport, strPtr(partnerID)), nil)
			},
			in:   desc("x"),
			want: incident.ErrNotResponsible,
		},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			ctrl := gomock.NewController(t)
			lookup := mocks.NewMockShipmentLookup(ctrl)
			repo := mocks.NewMockRepository(ctrl) // no Record expected
			if tt.lookup != nil {
				tt.lookup(lookup)
			}
			_, err := incident.NewReporter(lookup, repo).Report(context.Background(), tt.principal, shipCode, tt.in)
			if !errors.Is(err, tt.want) {
				t.Fatalf("err = %v, want %v", err, tt.want)
			}
		})
	}
}

func TestReport_Description(t *testing.T) {
	long500 := strings.Repeat("á", 500)
	long501 := strings.Repeat("á", 501)
	tests := []struct {
		name string
		in   incident.Input
		want error
		save string // trimmed text expected in Record when want == nil
	}{
		{name: "invalid body", in: incident.Input{BodyInvalid: true}, want: incident.ErrInvalidRequest},
		{name: "missing description", in: incident.Input{}, want: incident.ErrDescriptionRequired},
		{name: "empty", in: desc(""), want: incident.ErrDescriptionRequired},
		{name: "whitespace only", in: desc(" \t\n  "), want: incident.ErrDescriptionRequired},
		{name: "500 multibyte characters are accepted", in: desc(long500), save: long500},
		{name: "501 multibyte characters are too long", in: desc(long501), want: incident.ErrDescriptionTooLong},
		{name: "500 characters plus surrounding spaces are accepted", in: desc("  " + long500 + "\n"), save: long500},
		{name: "trimmed text is stored", in: desc("  line one\nline two  "), save: "line one\nline two"},
		{name: "U+0000 is invalid", in: desc("bad\x00text"), want: incident.ErrInvalidRequest},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			ctrl := gomock.NewController(t)
			lookup := mocks.NewMockShipmentLookup(ctrl)
			repo := mocks.NewMockRepository(ctrl)
			lookup.EXPECT().FindByCode(gomock.Any(), shipCode).
				Return(shipmentAt(shipment.StageOutForDelivery, strPtr(partnerID)), nil)
			if tt.want == nil {
				repo.EXPECT().Record(gomock.Any(), incident.NewIncident{
					ShipmentID: shipID, AuthorID: partnerID, Description: tt.save,
				}).Return(incident.Incident{Description: tt.save, Stage: "Out for delivery"}, nil)
			}
			got, err := incident.NewReporter(lookup, repo).Report(context.Background(), partnerPrincipal(), shipCode, tt.in)
			if !errors.Is(err, tt.want) {
				t.Fatalf("err = %v, want %v", err, tt.want)
			}
			if tt.want == nil && got.Description != tt.save {
				t.Fatalf("description = %q, want %q", got.Description, tt.save)
			}
		})
	}
}

func TestReport_AcceptedStagesReturnStoredIncident(t *testing.T) {
	for _, stage := range []shipment.Stage{shipment.StageAssignedToPartner, shipment.StageOutForDelivery} {
		t.Run(string(stage), func(t *testing.T) {
			ctrl := gomock.NewController(t)
			lookup := mocks.NewMockShipmentLookup(ctrl)
			repo := mocks.NewMockRepository(ctrl)
			at := time.Date(2026, 12, 6, 10, 15, 30, 123456000, time.UTC)
			lookup.EXPECT().FindByCode(gomock.Any(), shipCode).Return(shipmentAt(stage, strPtr(partnerID)), nil)
			repo.EXPECT().Record(gomock.Any(), gomock.Any()).Return(incident.Incident{
				Description: "Door closed",
				Author:      incident.Author{ID: partnerID, Name: "Transportes Rápido", Role: "ground partner"},
				ReportedAt:  at,
				Stage:       string(stage),
			}, nil)

			got, err := incident.NewReporter(lookup, repo).Report(context.Background(), partnerPrincipal(), shipCode, desc("Door closed"))
			if err != nil {
				t.Fatalf("unexpected error: %v", err)
			}
			if got.ShipmentCode != shipCode || got.Stage != string(stage) || !got.ReportedAt.Equal(at) ||
				got.Author.Name != "Transportes Rápido" {
				t.Fatalf("unexpected incident: %+v", got)
			}
		})
	}
}

func TestReport_ErrorsFromDependencies(t *testing.T) {
	boom := errors.New("boom")

	t.Run("lookup failure is not masked as 403", func(t *testing.T) {
		ctrl := gomock.NewController(t)
		lookup := mocks.NewMockShipmentLookup(ctrl)
		repo := mocks.NewMockRepository(ctrl)
		lookup.EXPECT().FindByCode(gomock.Any(), shipCode).Return(nil, boom)
		_, err := incident.NewReporter(lookup, repo).Report(context.Background(), partnerPrincipal(), shipCode, desc("x"))
		if !errors.Is(err, boom) || errors.Is(err, incident.ErrNotResponsible) {
			t.Fatalf("err = %v", err)
		}
	})

	for name, repoErr := range map[string]error{
		"repository failure":          boom,
		"delivered meanwhile (lock)":  incident.ErrShipmentDelivered,
		"reassigned meanwhile (lock)": incident.ErrNotResponsible,
	} {
		t.Run(name, func(t *testing.T) {
			ctrl := gomock.NewController(t)
			lookup := mocks.NewMockShipmentLookup(ctrl)
			repo := mocks.NewMockRepository(ctrl)
			lookup.EXPECT().FindByCode(gomock.Any(), shipCode).
				Return(shipmentAt(shipment.StageOutForDelivery, strPtr(partnerID)), nil)
			repo.EXPECT().Record(gomock.Any(), gomock.Any()).Return(incident.Incident{}, repoErr)
			_, err := incident.NewReporter(lookup, repo).Report(context.Background(), partnerPrincipal(), shipCode, desc("x"))
			if !errors.Is(err, repoErr) {
				t.Fatalf("err = %v, want %v", err, repoErr)
			}
		})
	}
}
