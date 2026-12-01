const fs = require('node:fs');
const { google } = require('googleapis');

function getDriveClient() {
  if (!process.env.GOOGLE_CLIENT_ID || !process.env.GOOGLE_REFRESH_TOKEN) {
    return null;
  }
  const oauth2Client = new google.auth.OAuth2(
    process.env.GOOGLE_CLIENT_ID,
    process.env.GOOGLE_CLIENT_SECRET,
    'https://developers.google.com/oauthplayground'
  );
  oauth2Client.setCredentials({ refresh_token: process.env.GOOGLE_REFRESH_TOKEN });
  return google.drive({ version: 'v3', auth: oauth2Client });
}

const ROOT_FOLDER_ID = process.env.GOOGLE_DRIVE_FOLDER_ID;
const BACKUP_FILENAME = 'mamusa_guayana_backup.db';

async function subirPdfADrive(rutaLocal, nombreArchivo) {
  const drive = getDriveClient();
  if (!drive) return null;

  const res = await drive.files.create({
    requestBody: {
      name: nombreArchivo,
      parents: ROOT_FOLDER_ID ? [ROOT_FOLDER_ID] : undefined,
      mimeType: 'application/pdf',
    },
    media: {
      mimeType: 'application/pdf',
      body: fs.createReadStream(rutaLocal),
    },
    fields: 'id, name, webViewLink',
  });

  return res.data.id;
}

async function descargarStreamDesdeDrive(fileId) {
  const drive = getDriveClient();
  if (!drive) throw new Error('Google Drive no configurado');
  const driveRes = await drive.files.get({ fileId, alt: 'media' }, { responseType: 'stream' });
  return driveRes.data;
}

async function respaldarBaseDatosEnDrive(db, rutaDbActual) {
  const drive = getDriveClient();
  if (!drive || !ROOT_FOLDER_ID) return null;

  const rutaTemp = `${rutaDbActual}.backup.tmp`;
  db.exec(`VACUUM INTO '${rutaTemp.replace(/'/g, "''")}'`);

  try {
    const busqueda = await drive.files.list({
      q: `name = '${BACKUP_FILENAME}' and '${ROOT_FOLDER_ID}' in parents and trashed = false`,
      fields: 'files(id)',
    });

    const existente = busqueda.data.files?.[0];
    const media = {
      mimeType: 'application/x-sqlite3',
      body: fs.createReadStream(rutaTemp),
    };

    if (existente) {
      await drive.files.update({ fileId: existente.id, media });
      return existente.id;
    } else {
      const creado = await drive.files.create({
        requestBody: { name: BACKUP_FILENAME, parents: [ROOT_FOLDER_ID] },
        media,
        fields: 'id',
      });
      return creado.data.id;
    }
  } finally {
    if (fs.existsSync(rutaTemp)) fs.unlinkSync(rutaTemp);
  }
}

module.exports = { subirPdfADrive, descargarStreamDesdeDrive, respaldarBaseDatosEnDrive };
