// Package incident exposes the HU-08 route a ground partner uses to report an
// incident. It owns no business rules: responsibility and description checks
// live in the domain, which this transport only maps to HTTP.
package incident

import (
	"context"
	"encoding/json"
	"errors"
	"log/slog"
	"net/http"
	"time"

	handlerauth "hubx-api/internal/handlers/auth"
	domain "hubx-api/internal/incident"
	domainshipment "hubx-api/internal/shipment"
)

//go:generate go tool mockgen -source=handler.go -destination=mocks/handler_mock.go -package=mocks

// maxBodyBytes bounds the request body (OWASP API4).
const maxBodyBytes = 16 * 1024

// reportedAtLayout renders UTC with microsecond precision, like HU-07 assignedAt.
const reportedAtLayout = "2006-01-02T15:04:05.999999Z07:00"

// Reporter is the domain operation used by this transport.
type Reporter interface {
	Report(ctx context.Context, principal domainshipment.Principal, code string, in domain.Input) (domain.Incident, error)
}

// PrincipalSource resolves the signed-in party from the request.
type PrincipalSource interface {
	Principal(r *http.Request) (domainshipment.Principal, error)
}

type claimsPrincipalSource struct{}

// NewClaimsPrincipalSource returns the JWT-backed PrincipalSource used by the
// flat RequireAuth middleware.
func NewClaimsPrincipalSource() PrincipalSource {
	return claimsPrincipalSource{}
}

func (claimsPrincipalSource) Principal(r *http.Request) (domainshipment.Principal, error) {
	claims := handlerauth.GetClaims(r.Context())
	if claims == nil {
		return domainshipment.Principal{}, errors.New("missing claims")
	}
	return domainshipment.Principal{UserID: claims.Sub, Role: domainshipment.Role(claims.Role)}, nil
}

type incidentHandler struct {
	reporter   Reporter
	principals PrincipalSource
}

// Register mounts POST /shipments/{code}/incidents on mux behind requireAuth
// (the flat 401 body family; no gateway change is needed).
func Register(
	mux *http.ServeMux,
	requireAuth func(http.Handler) http.Handler,
	reporter Reporter,
	principals PrincipalSource,
) {
	h := &incidentHandler{reporter: reporter, principals: principals}
	mux.Handle("POST /shipments/{code}/incidents", requireAuth(http.HandlerFunc(h.handleReport)))
}

type reportRequest struct {
	Description *string `json:"description"`
}

type authorResponse struct {
	ID   string `json:"id"`
	Name string `json:"name"`
	Role string `json:"role"`
}

type incidentResponse struct {
	ShipmentCode string         `json:"shipmentCode"`
	Description  string         `json:"description"`
	Author       authorResponse `json:"author"`
	ReportedAt   string         `json:"reportedAt"`
	Stage        string         `json:"stage"`
	Message      string         `json:"message"`
}

func (h *incidentHandler) handleReport(w http.ResponseWriter, r *http.Request) {
	principal, err := h.principals.Principal(r)
	if err != nil || principal.UserID == "" || principal.Role == "" {
		writeError(w, http.StatusUnauthorized, "UNAUTHORIZED", "Missing or invalid authorization")
		return
	}

	// The body is read first, but its problems reach the domain as a flag so
	// they are reported only after the responsibility and delivered checks.
	var body reportRequest
	r.Body = http.MaxBytesReader(w, r.Body, maxBodyBytes)
	in := domain.Input{}
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
		in.BodyInvalid = true
	} else {
		in.Description = body.Description
	}

	stored, err := h.reporter.Report(r.Context(), principal, r.PathValue("code"), in)
	if err != nil {
		status, code, message := httpError(err)
		if status == http.StatusInternalServerError {
			slog.Error("report incident failed", "error", err)
		}
		writeError(w, status, code, message)
		return
	}

	writeJSON(w, http.StatusCreated, incidentResponse{
		ShipmentCode: stored.ShipmentCode,
		Description:  stored.Description,
		Author:       authorResponse{ID: stored.Author.ID, Name: stored.Author.Name, Role: stored.Author.Role},
		ReportedAt:   stored.ReportedAt.UTC().Truncate(time.Microsecond).Format(reportedAtLayout),
		Stage:        stored.Stage,
		Message:      "Incident recorded",
	})
}

func httpError(err error) (int, string, string) {
	switch {
	case errors.Is(err, domain.ErrNotResponsible):
		return http.StatusForbidden, "NOT_RESPONSIBLE", "Only the ground partner responsible for the shipment can report incidents"
	case errors.Is(err, domain.ErrShipmentDelivered):
		return http.StatusConflict, "SHIPMENT_DELIVERED", "Incidents are not accepted on delivered shipments"
	case errors.Is(err, domain.ErrDescriptionRequired):
		return http.StatusBadRequest, "DESCRIPTION_REQUIRED", "Describe the problem"
	case errors.Is(err, domain.ErrDescriptionTooLong):
		return http.StatusBadRequest, "DESCRIPTION_TOO_LONG", "The description cannot exceed 500 characters"
	case errors.Is(err, domain.ErrInvalidRequest):
		return http.StatusBadRequest, "INVALID_REQUEST", "The incident data is invalid"
	default:
		return http.StatusInternalServerError, "INTERNAL_SERVER_ERROR", "An unexpected error occurred"
	}
}

type errorResponse struct {
	Error   string `json:"error"`
	Message string `json:"message"`
}

// writeError writes the flat error body shared by HU-01/HU-02/HU-06/HU-07.
func writeError(w http.ResponseWriter, status int, code, message string) {
	writeJSON(w, status, errorResponse{Error: code, Message: message})
}

func writeJSON(w http.ResponseWriter, status int, value any) {
	body, err := json.Marshal(value)
	if err != nil {
		http.Error(w, http.StatusText(http.StatusInternalServerError), http.StatusInternalServerError)
		return
	}
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	_, _ = w.Write(body)
}
