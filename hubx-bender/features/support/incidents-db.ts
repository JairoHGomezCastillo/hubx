import { spawn } from 'node:child_process';

// The incident checks that need PostgreSQL run only on the isolated local stack (make test-integration exports
// BENDER_DB_CHECKS=1). Deployed smoke runs never set it, so staging keeps running every rejection scenario through
// the gateway only.
export function dbChecksEnabled(): boolean {
  return process.env.BENDER_DB_CHECKS === '1';
}

/**
 * Counts the incidents stored for a shipment (read-only SELECT through docker compose exec psql, same mechanism as
 * tamper.ts). The shipment code is validated against ^HBX-[0-9A-F]{8}$ and passed as a psql variable, never
 * interpolated into the SQL text.
 */
export async function countIncidents(shipmentCode: string): Promise<number> {
  if (!/^HBX-[0-9A-F]{8}$/.test(shipmentCode)) {
    throw new Error(`Invalid shipment code format: ${shipmentCode}`);
  }
  const composeProject = process.env.BENDER_COMPOSE_PROJECT ?? 'hubx-it';
  const sql = `SELECT count(*) FROM incidents WHERE shipment_id = (SELECT id FROM shipments WHERE code = :'code');`;

  return new Promise<number>((resolve, reject) => {
    const child = spawn(
      'docker',
      [
        'compose',
        '-p', composeProject,
        'exec', '-T', 'postgres',
        'psql',
        '-U', 'hubx',
        '-d', 'hubx',
        '-t', '-A',
        '-v', `code=${shipmentCode}`,
        '-v', 'ON_ERROR_STOP=1',
        '-f', '-',
      ],
      { stdio: ['pipe', 'pipe', 'pipe'], timeout: 10_000 },
    );

    let stdout = '';
    let stderr = '';
    child.stdout.on('data', (data) => {
      stdout += data.toString();
    });
    child.stderr.on('data', (data) => {
      stderr += data.toString();
    });
    child.on('error', (error) => reject(new Error(`Failed to spawn docker: ${error.message}`)));
    child.on('close', (code) => {
      if (code !== 0) {
        reject(new Error(`Failed to count incidents of ${shipmentCode}: exit ${code}\n${stderr || stdout}`));
        return;
      }
      const count = Number.parseInt(stdout.trim(), 10);
      if (Number.isNaN(count)) {
        reject(new Error(`Unexpected psql output counting incidents of ${shipmentCode}: ${stdout}`));
        return;
      }
      resolve(count);
    });
    child.stdin.write(sql);
    child.stdin.end();
  });
}
