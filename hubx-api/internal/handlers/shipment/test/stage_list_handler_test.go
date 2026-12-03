package test

import (
	"encoding/json"
	"errors"
	"net/http"
	"net/http/httptest"
	"reflect"
	"testing"
	"time"

	"go.uber.org/mock/gomock"

	"hubx-api/internal/handlers/shipment"
	"hubx-api/internal/handlers/shipment/mocks"
	domainshipment "hubx-api/internal/shipment"
)

var stageOperator = domainshipment.Principal{UserID: "operator-1", Role: domainshipment.RoleOperator}

func serveStageList(t *testing.T, ctrl *gomock.Controller, url string, setup func(*mocks.MockStageLister, *mocks.MockPrincipalSource)) (*httptest.ResponseRecorder, map[string]any) {
	t.Helper()
	lister := mocks.NewMockStageLister(ctrl)
	principals := mocks.NewMockPrincipalSource(ctrl)
	setup(lister, principals)

	mux := http.NewServeMux()
	shipment.RegisterStageList(mux, noAuth, lister, principals)
	w := httptest.NewRecorder()
	mux.ServeHTTP(w, httptest.NewRequest(http.MethodGet, url, nil))

	var body map[string]any
	if err := json.NewDecoder(w.Body).Decode(&body); err != nil {
		t.Fatalf("decode response: %v", err)
	}
	return w, body
}

func TestHU06_StageListHandler_Success(t *testing.T) {
	ctrl := gomock.NewController(t)
	next := 20
	page := domainshipment.StagePage{
		Stage: domainshipment.StageInFlight,
		Shipments: []domainshipment.StageShipment{{
			Code: "HBX-7F3A9C21", Stage: domainshipment.StageInFlight, Origin: "Bogotá", Destination: "Miami",
			Flight: "AV-204", WeightKg: "120.0",
			CreatedAt: time.Date(2026, 12, 2, 10, 15, 30, 123456000, time.UTC),
		}},
		NextOffset: &next,
	}
	w, body := serveStageList(t, ctrl, "/shipments?stage=In%20flight&offset=20", func(l *mocks.MockStageLister, p *mocks.MockPrincipalSource) {
		p.EXPECT().Principal(gomock.Any()).Return(stageOperator, nil)
		l.EXPECT().List(gomock.Any(), stageOperator, "In flight", 20).Return(page, nil)
	})
	if w.Code != http.StatusOK {
		t.Fatalf("status = %d", w.Code)
	}
	if body["stage"] != "In flight" || body["nextOffset"] != float64(20) || body["message"] != nil {
		t.Errorf("body = %v", body)
	}
	items := body["shipments"].([]any)
	if len(items) != 1 {
		t.Fatalf("shipments = %v", items)
	}
	s := items[0].(map[string]any)
	if s["code"] != "HBX-7F3A9C21" || s["stage"] != "In flight" || s["origin"] != "Bogotá" ||
		s["destination"] != "Miami" || s["flight"] != "AV-204" {
		t.Errorf("item = %v", s)
	}
	if s["weightKg"] != float64(120) {
		t.Errorf("weightKg = %v (%T), want number 120", s["weightKg"], s["weightKg"])
	}
	if s["createdAt"] != "2026-12-02T10:15:30.123456Z" {
		t.Errorf("createdAt = %v", s["createdAt"])
	}
	if _, ok := s["customer"]; ok {
		t.Error("customer must not be returned")
	}
}

func TestHU06_StageListHandler_EmptyPage(t *testing.T) {
	ctrl := gomock.NewController(t)
	msg := "There are no shipments in that stage"
	w, body := serveStageList(t, ctrl, "/shipments?stage=Created", func(l *mocks.MockStageLister, p *mocks.MockPrincipalSource) {
		p.EXPECT().Principal(gomock.Any()).Return(stageOperator, nil)
		l.EXPECT().List(gomock.Any(), stageOperator, "Created", 0).
			Return(domainshipment.StagePage{Stage: domainshipment.StageCreated, Shipments: []domainshipment.StageShipment{}, Message: &msg}, nil)
	})
	if w.Code != http.StatusOK {
		t.Fatalf("status = %d", w.Code)
	}
	if items, ok := body["shipments"].([]any); !ok || len(items) != 0 {
		t.Errorf("shipments = %v, want []", body["shipments"])
	}
	if body["message"] != msg || body["nextOffset"] != nil {
		t.Errorf("body = %v", body)
	}
}

func TestHU06_StageListHandler_ParamParsing(t *testing.T) {
	tests := []struct {
		name       string
		url        string
		wantStage  string
		wantOffset int
	}{
		{"missing stage", "/shipments", "", 0},
		{"empty stage", "/shipments?stage=", "", 0},
		{"offset digits", "/shipments?stage=Created&offset=40", "Created", 40},
		{"offset negative", "/shipments?stage=Created&offset=-1", "Created", -1},
		{"offset text", "/shipments?stage=Created&offset=abc", "Created", -1},
		{"offset decimal", "/shipments?stage=Created&offset=1.5", "Created", -1},
		{"offset empty defaults", "/shipments?stage=Created&offset=", "Created", 0},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			ctrl := gomock.NewController(t)
			serveStageList(t, ctrl, tt.url, func(l *mocks.MockStageLister, p *mocks.MockPrincipalSource) {
				p.EXPECT().Principal(gomock.Any()).Return(stageOperator, nil)
				l.EXPECT().List(gomock.Any(), stageOperator, tt.wantStage, tt.wantOffset).
					Return(domainshipment.StagePage{Shipments: []domainshipment.StageShipment{}}, nil)
			})
		})
	}
}

func TestHU06_StageListHandler_Errors(t *testing.T) {
	valid := []any{"Created", "In flight", "At destination airport", "Assigned to partner", "Out for delivery", "Delivered"}
	tests := []struct {
		name       string
		err        error
		wantStatus int
		wantCode   string
		wantMsg    string
		wantValid  bool
	}{
		{"forbidden", domainshipment.ErrNoPermission, 403, "FORBIDDEN", "You do not have permission to see that list", false},
		{"unknown stage", domainshipment.ErrUnknownStage, 400, "INVALID_STAGE", "This stage does not exist", true},
		{"invalid offset", domainshipment.ErrInvalidOffset, 400, "INVALID_REQUEST", "The offset must be a whole number between 0 and 100000", false},
		{"internal", errors.New("db down"), 500, "INTERNAL_SERVER_ERROR", "An unexpected error occurred", false},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			ctrl := gomock.NewController(t)
			w, body := serveStageList(t, ctrl, "/shipments?stage=Created", func(l *mocks.MockStageLister, p *mocks.MockPrincipalSource) {
				p.EXPECT().Principal(gomock.Any()).Return(stageOperator, nil)
				l.EXPECT().List(gomock.Any(), stageOperator, "Created", 0).Return(domainshipment.StagePage{}, tt.err)
			})
			if w.Code != tt.wantStatus || body["error"] != tt.wantCode || body["message"] != tt.wantMsg {
				t.Fatalf("status=%d body=%v", w.Code, body)
			}
			if _, ok := body["shipments"]; ok {
				t.Error("error body must not carry shipments")
			}
			got, has := body["validStages"]
			if has != tt.wantValid || (has && !reflect.DeepEqual(got, valid)) {
				t.Errorf("validStages = %v", got)
			}
		})
	}
}

func TestHU06_StageListHandler_Unauthorized(t *testing.T) {
	ctrl := gomock.NewController(t)
	w, body := serveStageList(t, ctrl, "/shipments?stage=Created", func(l *mocks.MockStageLister, p *mocks.MockPrincipalSource) {
		p.EXPECT().Principal(gomock.Any()).Return(domainshipment.Principal{}, errors.New("no token"))
	})
	if w.Code != http.StatusUnauthorized || body["error"] != "UNAUTHORIZED" {
		t.Fatalf("status=%d body=%v", w.Code, body)
	}
}
