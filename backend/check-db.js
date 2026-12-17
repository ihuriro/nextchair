const { Client } = require('pg');
async function check() {
  const db = new Client({ connectionTimeoutMillis: 5000 });
  try {
    await db.connect();
    const info = await db.query('SELECT current_database() AS database, current_user AS account');
    const tables = await db.query("SELECT table_name FROM information_schema.tables WHERE table_schema='public' AND table_type='BASE TABLE'");
    const expected = ['users','salons','professionals','services','professional_services','visits'];
    const missing = expected.filter(t => !tables.rows.some(row => row.table_name === t));
    if (missing.length) throw new Error('Missing tables: ' + missing.join(', '));
    const board = await db.query('SELECT * FROM queue_board ORDER BY professional_id, people_ahead');
    console.log('Connected', info.rows[0], ' | 6 required tables found');
    console.table(board.rows);
  } finally { await db.end(); }
}
check().catch(err => {console.error(err.message); process.exitCode = 1;});
