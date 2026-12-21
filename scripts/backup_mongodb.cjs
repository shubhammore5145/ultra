const fs = require('fs');
const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '..', 'backend', '.env') });
require('dotenv').config({ path: path.join(__dirname, '..', '.env.local') });
require('dotenv').config({ path: path.join(__dirname, '..', '.env') });

const pool = require(path.join(__dirname, '..', 'backend', 'db.js'));

async function main() {
  const db = await pool.getDb();
  const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
  const outDir = path.join(__dirname, '..', 'backups', `backup_${stamp}`);
  fs.mkdirSync(outDir, { recursive: true });

  const collections = await db.listCollections().toArray();
  const summary = {};

  for (const col of collections) {
    if (col.name === 'external_barcode_cache') continue;
    const docs = await db.collection(col.name).find({}, { projection: { _id: 0 } }).toArray();
    fs.writeFileSync(
      path.join(outDir, `${col.name}.json`),
      JSON.stringify(docs, null, 2),
      'utf8'
    );
    summary[col.name] = docs.length;
  }

  fs.writeFileSync(
    path.join(outDir, '_manifest.json'),
    JSON.stringify({ createdAt: new Date().toISOString(), counts: summary }, null, 2),
    'utf8'
  );

  console.log(`✅ Backup saved to: ${outDir}`);
  console.log(JSON.stringify(summary, null, 2));

  const client = await pool.getClient();
  await client.close();
}

main().catch((err) => {
  console.error('❌ Backup failed:', err);
  process.exit(1);
});
