package shipment

import (
	"context"
	"errors"
	"log/slog"
	"net/http"
	"strconv"

	domainshipment "hubx-api/internal/shipment"
)

//go:generate go tool mockgen -source=stage_list_handler.go -destination=mocks/stage_list_handler_mock.go -package=mocks

// StageLister lists the shipments in a stage.
type StageLister interface {
	List(ctx context.Context, principal domainshipment.Principal, stage string, offset int) (domainshipment.StagePage, error)
}

type stageListItemResponse struct {
	Code        string `json:"code"`
	Stage       string `json:"stage"`
	Origin      string `json:"origin"`
	Destination string `json:"destination"`
	Flight      string `json:"flight"`
	WeightKg    any    `json:"weightKg"`
	CreatedAt   string `json:"createdAt"`
}

type stageListResponse struct {
	Stage      string                  `json:"stage"`
	Shipments  []stageListItemResponse `json:"shipments"`
	NextOffset *int                    `json:"nextOffset"`
	Message    *string                 `json:"message"`
}

type stageListHandler struct {
	lister     StageLister
	principals PrincipalSource
}

// RegisterStageList mounts the HU-06 list-by-stage route on mux. It uses the
// flat 401 body from RequireAuth, like HU-01, HU-04 and HU-07.
func RegisterStageList(
	mux *http.ServeMux,
	requireAuth func(http.Handler) http.Handler,
	lister StageLister,
	principals PrincipalSource,
) {
	h := &stageListHandler{lister: lister, principals: principals}
	mux.Handle("GET /shipments", requireAuth(http.HandlerFunc(h.handle)))
}

func (h *stageListHandler) handle(w http.ResponseWriter, r *http.Request) {
	principal, err := h.principals.Principal(r)
	if err != nil || principal.UserID == "" || principal.Role == "" {
		writeAssignedError(w, http.StatusUnauthorized, "UNAUTHORIZED", "Missing or invalid authorization.")
		return
	}

	query := r.URL.Query()
	stage := query.Get("stage")

	// Digits only, default 0; anything else becomes -1 so the domain rejects it
	// after the role and stage checks.
	offset := 0
	if offsetStr := query.Get("offset"); offsetStr != "" {
		parsed, convErr := strconv.Atoi(offsetStr)
		if !isDigits(offsetStr) || convErr != nil {
			offset = -1
		} else {
			offset = parsed
		}
	}

	page, err := h.lister.List(r.Context(), principal, stage, offset)
	if err != nil {
		switch {
		case errors.Is(err, domainshipment.ErrNoPermission):
			writeAssignedError(w, http.StatusForbidden, "FORBIDDEN", "You do not have permission to see that list")
		case errors.Is(err, domainshipment.ErrUnknownStage):
			valid := domainshipment.JourneyStages()
			names := make([]string, len(valid))
			for i, s := range valid {
				names[i] = string(s)
			}
			writeAssignedJSON(w, http.StatusBadRequest, map[string]any{
				"error":       "INVALID_STAGE",
				"message":     "This stage does not exist",
				"validStages": names,
			})
		case errors.Is(err, domainshipment.ErrInvalidOffset):
			writeAssignedError(w, http.StatusBadRequest, "INVALID_REQUEST", "The offset must be a whole number between 0 and 100000")
		default:
			slog.Error("stage list failed", "error", err)
			writeAssignedError(w, http.StatusInternalServerError, "INTERNAL_SERVER_ERROR", "An unexpected error occurred")
		}
		return
	}

	items := make([]stageListItemResponse, len(page.Shipments))
	for i, s := range page.Shipments {
		items[i] = stageListItemResponse{
			Code:        s.Code,
			Stage:       string(s.Stage),
			Origin:      s.Origin,
			Destination: s.Destination,
			Flight:      s.Flight,
			WeightKg:    parseWeightJSON(s.WeightKg),
			CreatedAt:   s.CreatedAt.UTC().Format("2006-01-02T15:04:05.000000Z07:00"),
		}
	}

	writeAssignedJSON(w, http.StatusOK, stageListResponse{
		Stage:      string(page.Stage),
		Shipments:  items,
		NextOffset: page.NextOffset,
		Message:    page.Message,
	})
}
