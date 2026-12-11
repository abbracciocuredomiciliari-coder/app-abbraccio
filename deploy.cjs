// Deploy su Aruba via SSH (password da backend/.env.deploy)
const { Client } = require('ssh2');
const fs = require('fs');
const path = require('path');

const env = Object.fromEntries(
  fs.readFileSync(path.join(__dirname, 'backend', '.env.deploy'), 'utf8')
    .split(/\r?\n/).filter(l => l.includes('=') && !l.startsWith('#'))
    .map(l => { const i = l.indexOf('='); return [l.slice(0, i).trim(), l.slice(i + 1).trim()]; })
);

const { ARUBA_HOST, ARUBA_USER, ARUBA_PASSWORD, ARUBA_REMOTE_PATH, ARUBA_PM2_NAME } = env;
const PKG = path.join(__dirname, 'deploy-pkg.tar.gz');
const REMOTE = ARUBA_REMOTE_PATH; // tarball contiene backend/ e frontend/ alla radice

const conn = new Client();
const log = (...a) => console.log(...a);

// Build locale + rigenerazione pacchetto PRIMA dell'upload: senza questo passo
// deploy.cjs caricherebbe un tarball vecchio (successo: pacchetto di novembre
// andato in produzione invece del codice nuovo).
const { execSync } = require('child_process');
log('── Build backend+frontend ──');
execSync('npm run build', { cwd: __dirname, stdio: 'inherit' });
log('── Pacchetto deploy-pkg.tar.gz ──');
execSync('tar -czf deploy-pkg.tar.gz deploy.cjs backend/package.json backend/src backend/dist frontend/dist', { cwd: __dirname, stdio: 'inherit' });

function execRemote(cmd) {
  return new Promise((resolve, reject) => {
    conn.exec(`bash -lc ${JSON.stringify(cmd)}`, (err, stream) => {
      if (err) return reject(err);
      let out = '';
      stream.on('data', d => { out += d; process.stdout.write(d); });
      stream.stderr.on('data', d => process.stderr.write(d));
      stream.on('close', code => code === 0 ? resolve(out) : reject(new Error(`exit ${code}`)));
    });
  });
}

conn.on('ready', async () => {
  try {
    log('Connessione SSH stabilita.');
    await execRemote(`test -d ${REMOTE}/backend && echo "remoto ok"`);
    log('Caricamento pacchetto...');
    await new Promise((resolve, reject) => {
      conn.sftp((err, sftp) => {
        if (err) return reject(err);
        const ws = sftp.createWriteStream('/tmp/deploy-pkg.tar.gz');
        ws.on('close', resolve); ws.on('error', reject);
        fs.createReadStream(PKG).pipe(ws);
      });
    });
    log('Upload completato. Carico script remoto...');
    const script = [
      'set -e',
      `mkdir -p ${REMOTE}/_backup`,
      `rm -rf ${REMOTE}/_backup/dist`,
      `cp -r ${REMOTE}/backend/dist ${REMOTE}/_backup/dist || true`,
      `tar -xzf /tmp/deploy-pkg.tar.gz -C ${REMOTE}`,
      `mkdir -p ${REMOTE}/backend/storage/firme`,
      `cd ${REMOTE}/backend`,
      'npm install --omit=dev --no-audit --no-fund 2>&1 | tail -3',
      `pm2 restart ${ARUBA_PM2_NAME} || pm2 start dist/index.js --name ${ARUBA_PM2_NAME}`,
      'sleep 2',
      `pm2 describe ${ARUBA_PM2_NAME} | grep -E "status|uptime" | head -3`,
      'nginx -s reload 2>/dev/null || service nginx reload 2>/dev/null || true',
      'echo DEPLOY_OK',
    ].join('\n') + '\n';
    await new Promise((resolve, reject) => {
      conn.sftp((err, sftp) => {
        if (err) return reject(err);
        const ws = sftp.createWriteStream('/tmp/deploy-run.sh');
        ws.on('close', resolve); ws.on('error', reject);
        ws.end(script);
      });
    });

    await execRemote('bash /tmp/deploy-run.sh');

    log('Deploy completato.');
    conn.end();
    process.exit(0);
  } catch (e) {
    console.error('DEPLOY FALLITO:', e.message);
    conn.end();
    process.exit(1);
  }
}).on('error', e => { console.error('SSH error:', e.message); process.exit(1); })
  .connect({ host: ARUBA_HOST, port: env.ARUBA_PORT || 22, username: ARUBA_USER, password: ARUBA_PASSWORD });
