const fs = require('node:fs');
const path = require('node:path');
const root = path.join(__dirname, '../..');
if (!process.env.DMEAS_TEST && fs.existsSync(path.join(root, '.env'))) {
  process.loadEnvFile(path.join(root, '.env'));
}
const mysql = !process.env.DMEAS_TEST && process.env.DB_ENGINE === 'mysql';
const data = process.env.DMEAS_TEST || path.join(root,'backend','local',mysql?'mysql':'portable');
fs.mkdirSync(path.join(data, 'uploads'), { recursive:true });
module.exports = {root, data, mysql, port:Number(process.env.PORT||5000)};
