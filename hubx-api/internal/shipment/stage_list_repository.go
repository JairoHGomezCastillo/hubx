package shipment

import "context"

//go:generate go tool mockgen -source=stage_list_repository.go -destination=mocks/stage_list_repository_mock.go -package=mocks

// StageListRepository reads the shipments whose current stage is a given one.
type StageListRepository interface {
	// ListByStage returns at most limit shipments in stage, newest created first
	// (created_at descending, then code descending), skipping offset rows.
	ListByStage(ctx context.Context, stage Stage, limit, offset int) ([]StageShipment, error)
}
