package test

import (
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"go.uber.org/mock/gomock"

	handler "hubx-api/internal/handlers/incident"
	"hubx-api/internal/handlers/incident/mocks"
	domain "hubx-api/internal/incident"
	"hubx-api/internal/shipment"
)

const (
	partnerID = "00000000-0000-4000-8000-000000000002"
	code      = "HBX-7F3A9C21"
)

func passThrough(next http.Handler) http.Handler { return next }

type fixedPrincipal struct {
	p   shipment.Principal
	err error
}

func (f fixedPrincipal) Principal(*http.Request) (shipment.Principal, error) { return f.p, f.err }

func newServer(t *testing.T, rep handler.Reporter, ps handler.PrincipalSource) http.Handler {
	t.Helper()
	mux := http.NewServeMux()
	handler.Register(mux, passThrough, rep, ps)
	return mux
}

func partner() fixedPrincipal {
	return fixedPrincipal{p: shipment.Principal{UserID: partnerID, Role: shipment.RoleGroundPartner}}
}

func post(h http.Handler, body string) *httptest.ResponseRecorder {
	req := httptest.NewRequest(http.MethodPost, "/shipments/"+code+"/incidents", strings.NewReader(body))
	req.Header.Set("Content-Type", "application/json")
	rec := httptest.NewRecorder()
	h.ServeHTTP(rec, req)
	return rec
}

func decode(t *testing.T, rec *httptest.ResponseRecorder) map[string]any {
	t.Helper()
	var m map[string]any
	if err := json.Unmarshal(rec.Body.Bytes(), &m); err != nil {
		t.Fatalf("body is not JSON: %q", rec.Body.String())
	}
	return m
}

func TestReport_Created(t *testing.T) {
	ctrl := gomock.NewController(t)
	rep := mocks.NewMockReporter(ctrl)
	// A nanosecond-precision instant must be rendered at microsecond precision, in UTC.
	at := time.Date(2026, 12, 6, 5, 15, 30, 123456789, time.FixedZone("x", -5*3600))
	rep.EXPECT().Report(gomock.Any(), shipment.Principal{UserID: partnerID, Role: shipment.RoleGroundPartner}, code,
		gomock.Cond(func(in domain.Input) bool {
			return in.Description != nil && *in.Description == "Door closed" && !in.BodyInvalid
		})).
		Return(domain.Incident{
			ShipmentCode: code,
			Description:  "Door closed",
			Author:       domain.Author{ID: partnerID, Name: "Transportes Rápido", Role: "ground partner"},
			ReportedAt:   at,
			Stage:        "Out for delivery",
		}, nil)

	rec := post(newServer(t, rep, partner()), `{"description":"Door closed","author":"ignored"}`)

	if rec.Code != http.StatusCreated {
		t.Fatalf("status = %d, body %s", rec.Code, rec.Body)
	}
	got := decode(t, rec)
	want := map[string]any{
		"shipmentCode": code,
		"description":  "Door closed",
		"author":       map[string]any{"id": partnerID, "name": "Transportes Rápido", "role": "ground partner"},
		"reportedAt":   "2026-12-06T10:15:30.123456Z",
		"stage":        "Out for delivery",
		"message":      "Incident recorded",
	}
	gotJSON, _ := json.Marshal(got)
	wantJSON, _ := json.Marshal(want)
	if string(gotJSON) != string(wantJSON) {
		t.Fatalf("body = %s\nwant   %s", gotJSON, wantJSON)
	}
}

func TestReport_ErrorMapping(t *testing.T) {
	tests := []struct {
		name    string
		err     error
		status  int
		code    string
		message string
	}{
		{"not responsible", domain.ErrNotResponsible, 403, "NOT_RESPONSIBLE", "Only the ground partner responsible for the shipment can report incidents"},
		{"delivered", domain.ErrShipmentDelivered, 409, "SHIPMENT_DELIVERED", "Incidents are not accepted on delivered shipments"},
		{"required", domain.ErrDescriptionRequired, 400, "DESCRIPTION_REQUIRED", "Describe the problem"},
		{"too long", domain.ErrDescriptionTooLong, 400, "DESCRIPTION_TOO_LONG", "The description cannot exceed 500 characters"},
		{"invalid", domain.ErrInvalidRequest, 400, "INVALID_REQUEST", "The incident data is invalid"},
		{"wrapped sentinel", errors.Join(errors.New("ctx"), domain.ErrNotResponsible), 403, "NOT_RESPONSIBLE", "Only the ground partner responsible for the shipment can report incidents"},
		{"unknown error", errors.New("db password leaked"), 500, "INTERNAL_SERVER_ERROR", "An unexpected error occurred"},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			ctrl := gomock.NewController(t)
			rep := mocks.NewMockReporter(ctrl)
			rep.EXPECT().Report(gomock.Any(), gomock.Any(), code, gomock.Any()).Return(domain.Incident{}, tt.err)

			rec := post(newServer(t, rep, partner()), `{"description":"x"}`)

			if rec.Code != tt.status {
				t.Fatalf("status = %d", rec.Code)
			}
			if ct := rec.Header().Get("Content-Type"); ct != "application/json" {
				t.Fatalf("content type = %q", ct)
			}
			got := decode(t, rec)
			if len(got) != 2 || got["error"] != tt.code || got["message"] != tt.message {
				t.Fatalf("body = %v", got)
			}
		})
	}
}

func TestReport_BodyProblemsReachTheDomainAsAFlag(t *testing.T) {
	tests := []struct {
		name string
		body string
		desc *string // expected description when the body decodes
		bad  bool
	}{
		{"malformed JSON", `{"description":`, nil, true},
		{"empty body", ``, nil, true},
		{"non-string description", `{"description":5}`, nil, true},
		{"null description", `{"description":null}`, nil, false},
		{"missing description", `{}`, nil, false},
		{"oversized body", `{"description":"` + strings.Repeat("a", 17*1024) + `"}`, nil, true},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			ctrl := gomock.NewController(t)
			rep := mocks.NewMockReporter(ctrl)
			rep.EXPECT().Report(gomock.Any(), gomock.Any(), code,
				gomock.Cond(func(in domain.Input) bool { return in.BodyInvalid == tt.bad && in.Description == tt.desc })).
				Return(domain.Incident{}, domain.ErrInvalidRequest)

			rec := post(newServer(t, rep, partner()), tt.body)
			if rec.Code != http.StatusBadRequest || decode(t, rec)["error"] != "INVALID_REQUEST" {
				t.Fatalf("status = %d, body %s", rec.Code, rec.Body)
			}
		})
	}
}

func TestReport_MalformedBodyFromNonResponsibleCallerIs403(t *testing.T) {
	ctrl := gomock.NewController(t)
	rep := mocks.NewMockReporter(ctrl)
	rep.EXPECT().Report(gomock.Any(), gomock.Any(), code,
		gomock.Cond(func(in domain.Input) bool { return in.BodyInvalid })).
		DoAndReturn(func(context.Context, shipment.Principal, string, domain.Input) (domain.Incident, error) {
			return domain.Incident{}, domain.ErrNotResponsible
		})

	rec := post(newServer(t, rep, partner()), `not json`)
	if rec.Code != http.StatusForbidden || decode(t, rec)["error"] != "NOT_RESPONSIBLE" {
		t.Fatalf("status = %d, body %s", rec.Code, rec.Body)
	}
}

func TestReport_NoPrincipalIs401WithoutCallingTheDomain(t *testing.T) {
	tests := map[string]fixedPrincipal{
		"error":      {err: errors.New("missing claims")},
		"empty user": {p: shipment.Principal{Role: shipment.RoleGroundPartner}},
		"empty role": {p: shipment.Principal{UserID: partnerID}},
	}
	for name, ps := range tests {
		t.Run(name, func(t *testing.T) {
			ctrl := gomock.NewController(t)
			rep := mocks.NewMockReporter(ctrl) // no Report expected
			rec := post(newServer(t, rep, ps), `{"description":"x"}`)
			if rec.Code != http.StatusUnauthorized || decode(t, rec)["error"] != "UNAUTHORIZED" {
				t.Fatalf("status = %d, body %s", rec.Code, rec.Body)
			}
		})
	}
}

func TestRegister_OnlyPostIsMountedBehindRequireAuth(t *testing.T) {
	ctrl := gomock.NewController(t)
	rep := mocks.NewMockReporter(ctrl)
	mux := http.NewServeMux()
	denied := func(http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) { w.WriteHeader(http.StatusUnauthorized) })
	}
	handler.Register(mux, denied, rep, partner())

	rec := post(mux, `{"description":"x"}`)
	if rec.Code != http.StatusUnauthorized {
		t.Fatalf("POST status = %d, want 401 from requireAuth", rec.Code)
	}

	req := httptest.NewRequest(http.MethodGet, "/shipments/"+code+"/incidents", nil)
	getRec := httptest.NewRecorder()
	mux.ServeHTTP(getRec, req)
	if getRec.Code != http.StatusMethodNotAllowed {
		t.Fatalf("GET status = %d, want 405", getRec.Code)
	}
}
