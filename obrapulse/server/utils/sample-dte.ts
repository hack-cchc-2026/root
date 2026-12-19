import { deflateSync } from 'node:zlib';

export interface SampleDte52Item {
  descripcion: string;
  cantidad: number;
  unidad: string;
}

export interface SampleDte52Data {
  tipo_dte: 52;
  nombre_dte: string;
  folio_dte: string;
  oc_referencia: string;
  emisor_razon_social: string;
  emisor_rut: string;
  receptor_obra: string;
  receptor_direccion: string;
  patente: string;
  chofer_nombre: string;
  chofer_rut: string;
  rut_transportista: string;
  fecha_emision: string;
  items: SampleDte52Item[];
  observaciones: string;
}

export function getSampleDte52Data(): SampleDte52Data {
  return {
    tipo_dte: 52,
    nombre_dte: 'GUIA DE DESPACHO ELECTRONICA',
    folio_dte: '52008941',
    oc_referencia: 'OC-4410',
    emisor_razon_social: 'Aceros Pacífico S.A.',
    emisor_rut: '76.120.450-3',
    receptor_obra: 'Edificio Apoquindo Norte',
    receptor_direccion: 'Av. Apoquindo 5400, Las Condes, Santiago',
    patente: 'KJTR-48',
    chofer_nombre: 'Carlos Muñoz R.',
    chofer_rut: '16.482.910-K',
    rut_transportista: '76.543.210-9',
    fecha_emision: new Date().toISOString().slice(0, 10),
    items: [
      {
        descripcion: 'Fierro A630-420H (12 mm)',
        cantidad: 105,
        unidad: 'paquetes',
      },
    ],
    observaciones: 'Despacho parcial en obra. Orden de Compra ref: OC-4410 (120 paquetes solicitados).',
  };
}

// 5x7 crisp bitmap font for pure-TS PNG rendering (zero native dependencies).
const FONT_5X7: Record<string, string[]> = {
  A: ['01110', '10001', '10001', '11111', '10001', '10001', '10001'],
  B: ['11110', '10001', '10001', '11110', '10001', '10001', '11110'],
  C: ['01110', '10001', '10000', '10000', '10000', '10001', '01110'],
  D: ['11100', '10010', '10001', '10001', '10001', '10010', '11100'],
  E: ['11111', '10000', '10000', '11110', '10000', '10000', '11111'],
  F: ['11111', '10000', '10000', '11110', '10000', '10000', '10000'],
  G: ['01110', '10001', '10000', '10111', '10001', '10001', '01110'],
  H: ['10001', '10001', '10001', '11111', '10001', '10001', '10001'],
  I: ['01110', '00100', '00100', '00100', '00100', '00100', '01110'],
  J: ['00111', '00010', '00010', '00010', '10010', '10010', '01100'],
  K: ['10001', '10010', '10100', '11000', '10100', '10010', '10001'],
  L: ['10000', '10000', '10000', '10000', '10000', '10000', '11111'],
  M: ['10001', '11011', '10101', '10101', '10001', '10001', '10001'],
  N: ['10001', '11001', '10101', '10011', '10001', '10001', '10001'],
  O: ['01110', '10001', '10001', '10001', '10001', '10001', '01110'],
  P: ['11110', '10001', '10001', '11110', '10000', '10000', '10000'],
  Q: ['01110', '10001', '10001', '10001', '10101', '10010', '01101'],
  R: ['11110', '10001', '10001', '11110', '10100', '10010', '10001'],
  S: ['01111', '10000', '10000', '01110', '00001', '00001', '11110'],
  T: ['11111', '00100', '00100', '00100', '00100', '00100', '00100'],
  U: ['10001', '10001', '10001', '10001', '10001', '10001', '01110'],
  V: ['10001', '10001', '10001', '10001', '10001', '01010', '00100'],
  W: ['10001', '10001', '10001', '10101', '10101', '11011', '10001'],
  X: ['10001', '10001', '01010', '00100', '01010', '10001', '10001'],
  Y: ['10001', '10001', '01010', '00100', '00100', '00100', '00100'],
  Z: ['11111', '00001', '00010', '00100', '01000', '10000', '11111'],
  '0': ['01110', '10001', '10011', '10101', '11001', '10001', '01110'],
  '1': ['00100', '01100', '00100', '00100', '00100', '00100', '01110'],
  '2': ['01110', '10001', '00001', '00110', '01000', '10000', '11111'],
  '3': ['11110', '00001', '00001', '01110', '00001', '00001', '11110'],
  '4': ['00010', '00110', '01010', '10010', '11111', '00010', '00010'],
  '5': ['11111', '10000', '10000', '11110', '00001', '00001', '11110'],
  '6': ['01110', '10000', '10000', '11110', '10001', '10001', '01110'],
  '7': ['11111', '00001', '00010', '00100', '01000', '01000', '01000'],
  '8': ['01110', '10001', '10001', '01110', '10001', '10001', '01110'],
  '9': ['01110', '10001', '10001', '01111', '00001', '00001', '01110'],
  '-': ['00000', '00000', '00000', '11111', '00000', '00000', '00000'],
  '.': ['00000', '00000', '00000', '00000', '00000', '01100', '01100'],
  ',': ['00000', '00000', '00000', '00000', '00100', '00100', '01000'],
  ':': ['00000', '01100', '01100', '00000', '01100', '01100', '00000'],
  '/': ['00001', '00010', '00010', '00100', '01000', '01000', '10000'],
  '(': ['00010', '00100', '01000', '01000', '01000', '00100', '00010'],
  ')': ['01000', '00100', '00010', '00010', '00010', '00100', '01000'],
  '#': ['01010', '11111', '01010', '01010', '11111', '01010', '00000'],
  '%': ['11001', '11010', '00010', '00100', '01000', '01011', '10011'],
  ' ': ['00000', '00000', '00000', '00000', '00000', '00000', '00000'],
};

const CRC32_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[i] = c >>> 0;
  }
  return table;
})();

function crc32(buf: Buffer): number {
  let crc = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    crc = CRC32_TABLE[(crc ^ buf[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function pngChunk(type: string, data: Buffer): Buffer {
  const typeBuf = Buffer.from(type, 'ascii');
  const lenBuf = Buffer.alloc(4);
  lenBuf.writeUInt32BE(data.length, 0);
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([lenBuf, typeBuf, data, crcBuf]);
}

function normalizeGlyphText(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase();
}

export function generateSampleDte52Png(): {
  base64: string;
  mimeType: 'image/png';
  dataUrl: string;
  data: SampleDte52Data;
} {
  const data = getSampleDte52Data();
  const width = 1000;
  const height = 660;
  const stride = width * 3 + 1;
  const raw = Buffer.alloc(stride * height);

  const setFilterBytes = () => {
    for (let y = 0; y < height; y++) {
      raw[y * stride] = 0;
    }
  };

  const setPixel = (x: number, y: number, r: number, g: number, b: number) => {
    if (x < 0 || x >= width || y < 0 || y >= height) return;
    const idx = y * stride + 1 + x * 3;
    raw[idx] = r;
    raw[idx + 1] = g;
    raw[idx + 2] = b;
  };

  const fillRect = (
    x: number,
    y: number,
    w: number,
    h: number,
    r: number,
    g: number,
    b: number
  ) => {
    for (let yy = y; yy < y + h; yy++) {
      for (let xx = x; xx < x + w; xx++) {
        setPixel(xx, yy, r, g, b);
      }
    }
  };

  const strokeRect = (
    x: number,
    y: number,
    w: number,
    h: number,
    thickness: number,
    r: number,
    g: number,
    b: number
  ) => {
    fillRect(x, y, w, thickness, r, g, b);
    fillRect(x, y + h - thickness, w, thickness, r, g, b);
    fillRect(x, y, thickness, h, r, g, b);
    fillRect(x + w - thickness, y, thickness, h, r, g, b);
  };

  const drawText = (
    text: string,
    x: number,
    y: number,
    scale: number,
    r: number,
    g: number,
    b: number
  ) => {
    const clean = normalizeGlyphText(text);
    let cursorX = x;
    for (const ch of clean) {
      const glyph = FONT_5X7[ch] ?? FONT_5X7[' '];
      for (let row = 0; row < 7; row++) {
        const line = glyph[row];
        for (let col = 0; col < 5; col++) {
          if (line[col] === '1') {
            fillRect(cursorX + col * scale, y + row * scale, scale, scale, r, g, b);
          }
        }
      }
      cursorX += 6 * scale;
    }
  };

  setFilterBytes();
  // White paper background
  fillRect(0, 0, width, height, 255, 255, 255);
  // Outer border
  strokeRect(20, 20, width - 40, height - 40, 3, 30, 41, 59);

  // Issuer block (left)
  drawText(data.emisor_razon_social, 48, 52, 4, 15, 23, 42);
  drawText(`RUT EMISOR: ${data.emisor_rut}`, 48, 96, 2, 51, 65, 85);
  drawText('GIRO: DISTRIBUCION DE ACEROS Y MATERIALES', 48, 122, 2, 71, 85, 105);
  drawText('CASA MATRIZ: AV. INDUSTRIAL 1850, SANTIAGO', 48, 148, 2, 71, 85, 105);

  // Red SII DTE 52 box (right)
  strokeRect(610, 40, 342, 134, 4, 185, 28, 28);
  drawText(`R.U.T.: ${data.emisor_rut}`, 640, 58, 3, 185, 28, 28);
  drawText('GUIA DE DESPACHO', 636, 90, 3, 185, 28, 28);
  drawText('ELECTRONICA DTE 52', 636, 118, 2, 185, 28, 28);
  drawText(`FOLIO NRO: ${data.folio_dte}`, 636, 142, 3, 185, 28, 28);

  // Section header: Receiver & SII Res 144 Transport
  fillRect(40, 198, width - 80, 34, 15, 23, 42);
  drawText('DATOS RECEPCION Y TRANSPORTE (RES. EX. SII NRO 144)', 56, 208, 2, 255, 255, 255);

  strokeRect(40, 232, width - 80, 156, 2, 148, 163, 184);
  drawText(`OBRA: ${data.receptor_obra}`, 56, 250, 2, 15, 23, 42);
  drawText(`DIRECCION: ${data.receptor_direccion}`, 56, 278, 2, 51, 65, 85);
  drawText(`FECHA EMISION: ${data.fecha_emision}`, 56, 306, 2, 15, 23, 42);
  drawText(`ORDEN DE COMPRA: ${data.oc_referencia}`, 540, 306, 2, 15, 23, 42);
  drawText(`PATENTE: ${data.patente}`, 56, 334, 2, 15, 23, 42);
  drawText(`RUT TRANSPORTISTA: ${data.rut_transportista}`, 540, 334, 2, 15, 23, 42);
  drawText(`CHOFER: ${data.chofer_nombre}`, 56, 362, 2, 15, 23, 42);
  drawText(`RUT CHOFER: ${data.chofer_rut}`, 540, 362, 2, 15, 23, 42);

  // Items table
  fillRect(40, 412, width - 80, 34, 30, 64, 175);
  drawText('ITEM', 56, 422, 2, 255, 255, 255);
  drawText('DESCRIPCION MATERIAL', 150, 422, 2, 255, 255, 255);
  drawText('CANTIDAD', 660, 422, 2, 255, 255, 255);
  drawText('UNIDAD', 820, 422, 2, 255, 255, 255);

  strokeRect(40, 446, width - 80, 62, 2, 148, 163, 184);
  const item = data.items[0];
  drawText('1', 64, 468, 3, 15, 23, 42);
  drawText(item.descripcion, 150, 468, 3, 15, 23, 42);
  drawText(String(item.cantidad), 680, 468, 3, 185, 28, 28);
  drawText(item.unidad, 816, 468, 3, 15, 23, 42);

  // Observations
  strokeRect(40, 528, width - 80, 82, 2, 203, 213, 225);
  drawText('OBSERVACIONES:', 56, 544, 2, 51, 65, 85);
  drawText('DESPACHO PARCIAL. OC-4410 PEDIDOS: 120 PAQUETES.', 56, 570, 2, 15, 23, 42);
  drawText('ENTREGADOS EN GUIA: 105 PAQUETES (DIFERENCIA 15).', 56, 590, 2, 185, 28, 28);

  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 2; // RGB
  ihdr[10] = 0; // compression
  ihdr[11] = 0; // filter
  ihdr[12] = 0; // interlace

  const idat = deflateSync(raw);
  const pngBuffer = Buffer.concat([
    signature,
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', idat),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);

  const base64 = pngBuffer.toString('base64');
  return {
    base64,
    mimeType: 'image/png',
    dataUrl: `data:image/png;base64,${base64}`,
    data,
  };
}
