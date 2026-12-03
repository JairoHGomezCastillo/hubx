package shipment

import (
	"context"
	"errors"
	"time"
)

// ErrUnknownStage is returned when the requested stage is not one of the six stages.
var ErrUnknownStage = errors.New("unknown stage")

// StageShipment represents one shipment in a stage list.
type StageShipment struct {
	Code        string
	Stage       Stage
	Origin      string
	Destination string
	Flight      string
	WeightKg    string
	CreatedAt   time.Time
}

// StagePage is the paginated result of listing the shipments in a stage.
type StagePage struct {
	Stage      Stage
	Shipments  []StageShipment
	NextOffset *int
	Message    *string
}

// StageLister lists the shipments whose current stage is a given one.
type StageLister interface {
	List(ctx context.Context, principal Principal, stage string, offset int) (StagePage, error)
}

type stageLister struct {
	repo StageListRepository
}

// NewStageLister returns a StageLister backed by repo.
func NewStageLister(repo StageListRepository) StageLister {
	return &stageLister{repo: repo}
}

// JourneyStages returns the six stages in journey order (a fresh copy).
func JourneyStages() []Stage {
	return []Stage{
		StageCreated,
		StageInFlight,
		StageAtDestinationAirport,
		StageAssignedToPartner,
		StageOutForDelivery,
		StageDelivered,
	}
}

// List returns one page of the shipments in stage, newest created first. Only an
// operator may list. Validation order: role, stage (exact, case-sensitive), offset.
// It requests PageSize+1 rows to compute nextOffset.
func (l *stageLister) List(ctx context.Context, principal Principal, stage string, offset int) (StagePage, error) {
	if principal.Role != RoleOperator {
		return StagePage{}, ErrNoPermission
	}

	var requested Stage
	found := false
	for _, s := range JourneyStages() {
		if string(s) == stage {
			requested, found = s, true
			break
		}
	}
	if !found {
		return StagePage{}, ErrUnknownStage
	}

	if offset < 0 || offset > MaxOffset {
		return StagePage{}, ErrInvalidOffset
	}

	rows, err := l.repo.ListByStage(ctx, requested, PageSize+1, offset)
	if err != nil {
		return StagePage{}, err
	}

	var nextOffset *int
	if len(rows) > PageSize {
		rows = rows[:PageSize]
		next := offset + PageSize
		nextOffset = &next
	}

	if len(rows) == 0 {
		msg := "There are no shipments in that stage"
		return StagePage{Stage: requested, Shipments: []StageShipment{}, Message: &msg}, nil
	}

	return StagePage{Stage: requested, Shipments: rows, NextOffset: nextOffset}, nil
}
