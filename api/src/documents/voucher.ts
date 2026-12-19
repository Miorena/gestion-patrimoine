import PDFDocument from 'pdfkit';
import { FONT_BOLD, FONT_ITALIC, FONT_REGULAR } from './pdf-fonts';
import { EntityManager } from 'typeorm';
import { Asset } from '../assets/entities/asset.entity';
import { User } from '../users/entities/user.entity';
import { AssetDocument } from './entities/document.entity';

// Un lieu (service + direction + agent facultatif) tel qu'il apparaît sur le bon
export interface VoucherPlace {
  service: string;
  direction: string;
  agent: string | null;
}

export interface VoucherParams {
  kind: 'bon_affectation' | 'bon_transfert';
  assignmentId: number;
  assetId: number;
  quantity: number;
  date: string; // YYYY-MM-DD
  to: VoucherPlace;
  from?: VoucherPlace; // origine (transfert seulement)
  reason?: string | null;
  userId: number;
}

// 2026-03-05 -> 05/03/2026
function formatDate(iso: string) {
  const [year, month, day] = iso.split('-');
  return `${day}/${month}/${year}`;
}

// Dessine le PDF et renvoie son contenu en mémoire
function renderPdf(draw: (doc: PDFKit.PDFDocument) => void): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    // Police par défaut fournie par nous : pdfkit ne va pas chercher ses polices standard sur le disque
    const doc = new PDFDocument({
      size: 'A4',
      margin: 56,
      font: FONT_REGULAR,
    } as unknown as PDFKit.PDFDocumentOptions);
    doc.registerFont('Regular', FONT_REGULAR);
    doc.registerFont('Bold', FONT_BOLD);
    doc.registerFont('Italic', FONT_ITALIC);
    const chunks: Buffer[] = [];
    doc.on('data', (chunk: Buffer) => chunks.push(chunk));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);
    draw(doc);
    doc.end();
  });
}

// Une ligne « Libellé : valeur » alignée sur deux colonnes
function field(doc: PDFKit.PDFDocument, label: string, value: string) {
  const y = doc.y;
  doc
    .font('Bold')
    .fontSize(10)
    .fillColor('#444444')
    .text(label, 56, y, { width: 150 });
  doc
    .font('Regular')
    .fontSize(11)
    .fillColor('#000000')
    .text(value, 210, y, { width: 330 });
  doc.moveDown(0.5);
}

function placeLines(place: VoucherPlace) {
  return [
    place.service + ' (' + place.direction + ')',
    place.agent ? 'Agent : ' + place.agent : 'Aucun agent en particulier',
  ];
}

// Zone de signature : titre, nom, date, trait pour signer
function signatureBox(
  doc: PDFKit.PDFDocument,
  title: string,
  x: number,
  y: number,
  width: number,
) {
  doc.rect(x, y, width, 120).strokeColor('#999999').lineWidth(0.8).stroke();
  doc
    .font('Bold')
    .fontSize(10)
    .fillColor('#000000')
    .text(title, x + 8, y + 8, { width: width - 16 });
  doc.font('Regular').fontSize(9).fillColor('#555555');
  doc.text('Nom : ……………………………………', x + 8, y + 36, { width: width - 16 });
  doc.text('Date : ……… / ……… / ………………', x + 8, y + 54, { width: width - 16 });
  doc.text('Signature :', x + 8, y + 76, { width: width - 16 });
}

// Génère le bon (affectation ou transfert), l'enregistre dans la table document et renvoie son identifiant.
// Appelée à l'intérieur de la transaction du mouvement : si le bon échoue, le mouvement est annulé.
export async function createVoucher(
  manager: EntityManager,
  params: VoucherParams,
): Promise<number> {
  const asset = await manager.findOneByOrFail(Asset, { id: params.assetId });
  const user = await manager.findOneByOrFail(User, { id: params.userId });

  const isTransfer = params.kind === 'bon_transfert';
  const prefix = isTransfer ? 'BT' : 'BA';
  const number = `${prefix}-${params.date.slice(0, 4)}-${String(params.assignmentId).padStart(5, '0')}`;
  const title = isTransfer ? 'BON DE TRANSFERT' : "BON D'AFFECTATION";

  const pdf = await renderPdf((doc) => {
    doc
      .font('Bold')
      .fontSize(20)
      .fillColor('#000000')
      .text(title, { align: 'center' });
    doc.moveDown(0.3);
    doc
      .font('Regular')
      .fontSize(11)
      .fillColor('#444444')
      .text(`N° ${number}  ·  ${formatDate(params.date)}`, { align: 'center' });
    doc.moveDown(0.8);
    doc
      .moveTo(56, doc.y)
      .lineTo(539, doc.y)
      .strokeColor('#000000')
      .lineWidth(1)
      .stroke();
    doc.moveDown(1);

    doc.font('Bold').fontSize(12).fillColor('#000000').text('Bien concerné');
    doc.moveDown(0.4);
    field(doc, 'Code d’inventaire', asset.code);
    field(doc, 'Désignation', asset.designation);
    if (asset.managedByLot)
      field(
        doc,
        'Quantité',
        `${params.quantity} unité(s) sur ${asset.quantity}`,
      );
    doc.moveDown(0.6);

    if (isTransfer && params.from) {
      doc
        .font('Bold')
        .fontSize(12)
        .fillColor('#000000')
        .text('Cédant (origine)');
      doc.moveDown(0.4);
      for (const line of placeLines(params.from)) field(doc, '', line);
      doc.moveDown(0.4);
    }

    doc
      .font('Bold')
      .fontSize(12)
      .fillColor('#000000')
      .text(isTransfer ? 'Receveur (destination)' : 'Bénéficiaire');
    doc.moveDown(0.4);
    for (const line of placeLines(params.to)) field(doc, '', line);
    doc.moveDown(0.6);

    if (params.reason) {
      doc.font('Bold').fontSize(12).fillColor('#000000').text('Motif');
      doc.moveDown(0.4);
      doc.font('Regular').fontSize(11).text(params.reason, { width: 483 });
      doc.moveDown(0.6);
    }

    field(doc, 'Établi par', user.name);
    doc.moveDown(0.8);
    doc
      .font('Italic')
      .fontSize(9)
      .fillColor('#555555')
      .text(
        isTransfer
          ? 'Le receveur reconnaît avoir reçu le bien ci-dessus en bon état de fonctionnement et en devient responsable.'
          : 'Le bénéficiaire reconnaît avoir reçu le bien ci-dessus en bon état de fonctionnement et en devient responsable.',
        56,
        doc.y,
        { width: 483 },
      );

    // Trois zones de signature côte à côte
    const top = Math.max(doc.y + 24, 520);
    const width = 153;
    signatureBox(
      doc,
      isTransfer ? 'Cédant' : 'Remettant (gestionnaire)',
      56,
      top,
      width,
    );
    signatureBox(
      doc,
      isTransfer ? 'Receveur' : 'Bénéficiaire',
      56 + width + 12,
      top,
      width,
    );
    signatureBox(doc, 'Responsable (visa)', 56 + 2 * (width + 12), top, width);

    doc
      .font('Regular')
      .fontSize(8)
      .fillColor('#888888')
      .text(
        'Document généré automatiquement. À imprimer, signer, puis déposer le scan signé dans l’onglet Documents du bien.',
        56,
        760,
        { width: 483, align: 'center' },
      );
  });

  const [row] = (
    await manager.insert(AssetDocument, {
      fileName: `${number}.pdf`,
      type: params.kind,
      size: pdf.length,
      content: pdf,
      assetId: params.assetId,
      assignmentId: params.assignmentId,
      uploadedById: params.userId,
    })
  ).identifiers;
  return row.id as number;
}
