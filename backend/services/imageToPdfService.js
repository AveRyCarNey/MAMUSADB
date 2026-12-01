const fs = require('node:fs');
const path = require('node:path');
const sharp = require('sharp');
const { PDFDocument } = require('pdf-lib');

async function procesarLoteAPdf(archivosSubidos, carpetaDestino, nombreBase) {
  fs.mkdirSync(carpetaDestino, { recursive: true });
  const nombrePdfFinal = `${Date.now()}_${nombreBase.replace(/[^a-zA-Z0-9_-]/g, '_')}.pdf`;
  const rutaPdfFinal = path.join(carpetaDestino, nombrePdfFinal);

  // Caso A: El usuario subió un único PDF
  if (archivosSubidos.length === 1 && archivosSubidos[0].mimetype === 'application/pdf') {
    fs.copyFileSync(archivosSubidos[0].path, rutaPdfFinal);
    fs.unlinkSync(archivosSubidos[0].path);
    return {
      rutaPdf: rutaPdfFinal,
      nombreArchivo: nombrePdfFinal,
      totalPaginas: null,
      imagenesOptimizadas: [],
    };
  }

  // Caso B: El usuario subió una o varias fotos de páginas
  const pdfDoc = await PDFDocument.create();
  const imagenesOptimizadas = [];

  const fotosOrdenadas = [...archivosSubidos].sort((a, b) =>
    a.originalname.localeCompare(b.originalname, undefined, { numeric: true })
  );

  for (const foto of fotosOrdenadas) {
    try {
      const bufferJpeg = await sharp(foto.path)
        .rotate()
        .resize({ width: 1650, withoutEnlargement: true })
        .grayscale()
        .normalize()
        .jpeg({ quality: 78, mozjpeg: true })
        .toBuffer();

      imagenesOptimizadas.push(bufferJpeg);

      const imagenEmbebida = await pdfDoc.embedJpg(bufferJpeg);
      const { width, height } = imagenEmbebida.scale(1);
      const pagina = pdfDoc.addPage([width, height]);
      pagina.drawImage(imagenEmbebida, { x: 0, y: 0, width, height });
    } finally {
      if (fs.existsSync(foto.path)) fs.unlinkSync(foto.path);
    }
  }

  const pdfBytes = await pdfDoc.save();
  fs.writeFileSync(rutaPdfFinal, pdfBytes);

  return {
    rutaPdf: rutaPdfFinal,
    nombreArchivo: nombrePdfFinal,
    totalPaginas: fotosOrdenadas.length,
    imagenesOptimizadas,
  };
}

module.exports = { procesarLoteAPdf };
