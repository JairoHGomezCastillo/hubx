package shipment

import (
	"context"
	"fmt"
)

type postgresStageListRepository struct {
	db DB
}

// NewPostgresStageListRepository creates a PostgreSQL-backed stage list repository.
func NewPostgresStageListRepository(db DB) StageListRepository {
	return &postgresStageListRepository{db: db}
}

// ListByStage returns one page of shipments in stage, newest created first.
func (r *postgresStageListRepository) ListByStage(ctx context.Context, stage Stage, limit, offset int) ([]StageShipment, error) {
	query := `SELECT code, stage, origin, destination, flight, weight_kg::text, created_at
		FROM shipments
		WHERE stage = $1
		ORDER BY created_at DESC, code DESC
		LIMIT $2 OFFSET $3`

	rows, err := r.db.QueryContext(ctx, query, string(stage), limit, offset)
	if err != nil {
		return nil, fmt.Errorf("list shipments by stage: %w", err)
	}
	defer rows.Close()

	result := []StageShipment{}
	for rows.Next() {
		var s StageShipment
		var st string
		if err := rows.Scan(&s.Code, &st, &s.Origin, &s.Destination, &s.Flight, &s.WeightKg, &s.CreatedAt); err != nil {
			return nil, fmt.Errorf("scan shipment in stage: %w", err)
		}
		s.Stage = Stage(st)
		result = append(result, s)
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("iterate shipments in stage: %w", err)
	}
	return result, nil
}
