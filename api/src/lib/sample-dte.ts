// Pure Web-Standards PNG generator for sample DTE 52 (Res. Ex. SII Nº 144).
// Zero Node.js built-ins: runs natively on Cloudflare Workers and Node 24.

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
  expected_qty: number;
  items: SampleDte52Item[];
  observaciones: string;
}

export function getSampleDte52Data(): SampleDte52Data {
  return {
    tipo_dte: 52,
    nombre_dte: 'GUIA DE DESPACHO ELECTRONICA',
    folio_dte: '52008941',
    oc_referencia: 'OC-1001',
    emisor_razon_social: 'Aceros del Sur (ficticio)',
    emisor_rut: '76.120.450-3',
    receptor_obra: 'Edificio Los Aromos (ficticio)',
    receptor_direccion: 'Av. Los Aromos 1234, Las Condes',
    patente: 'KJTR-48',
    chofer_nombre: 'Carlos Munoz R.',
    chofer_rut: '16.482.910-K',
    rut_transportista: '76.543.210-9',
    fecha_emision: new Date().toISOString().slice(0, 10),
    expected_qty: 120,
    items: [
      {
        descripcion: 'Fierro A630-420H (12 mm)',
        cantidad: 105,
        unidad: 'paquetes',
      },
    ],
    observaciones: 'Despacho parcial en obra. OC-1001 (120 paquetes solicitados, 105 entregados).',
  };
}

// 5x7 crisp bitmap font (ASCII uppercase + digits + punctuation)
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
  '5': ['11111', '10000', '11110', '00001', '00001', '10001', '01110'],
  '6': ['01110', '10000', '11110', '10001', '10001', '10001', '01110'],
  '7': ['11111', '00001', '00010', '00100', '01000', '01000', '01000'],
  '8': ['01110', '10001', '10001', '01110', '10001', '10001', '01110'],
  '9': ['01110', '10001', '10001', '01111', '00001', '00010', '01100'],
  '-': ['00000', '00000', '00000', '11111', '00000', '00000', '00000'],
  '.': ['00000', '00000', '00000', '00000', '00000', '01100', '01100'],
  ':': ['00000', '01100', '01100', '00000', '01100', '01100', '00000'],
  '/': ['00001', '00010', '00100', '00100', '01000', '10000', '00000'],
  ',': ['00000', '00000', '00000', '00000', '01100', '00100', '01000'],
  '(': ['00010', '00100', '01000', '01000', '01000', '00100', '00010'],
  ')': ['01000', '00100', '00010', '00010', '00010', '00100', '01000'],
  '%': ['11001', '11010', '00010', '00100', '01000', '01011', '10011'],
  ' ': ['00000', '00000', '00000', '00000', '00000', '00000', '00000'],
};

function sanitizeAscii(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/º/g, '')
    .replace(/°/g, '')
    .replace(/Ø/g, 'O')
    .toUpperCase();
}

const CRC_TABLE = (() => {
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

function crc32(bytes: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) {
    c = CRC_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function writeU32BE(out: Uint8Array, offset: number, value: number): void {
  out[offset] = (value >>> 24) & 0xff;
  out[offset + 1] = (value >>> 16) & 0xff;
  out[offset + 2] = (value >>> 8) & 0xff;
  out[offset + 3] = value & 0xff;
}

function pngChunk(type: string, data: Uint8Array): Uint8Array {
  const out = new Uint8Array(12 + data.length);
  writeU32BE(out, 0, data.length);
  for (let i = 0; i < 4; i++) out[4 + i] = type.charCodeAt(i);
  out.set(data, 8);
  const crc = crc32(out.subarray(4, 8 + data.length));
  writeU32BE(out, 8 + data.length, crc);
  return out;
}

async function zlibDeflate(raw: Uint8Array): Promise<Uint8Array> {
  const cs = new CompressionStream('deflate');
  const writer = cs.writable.getWriter();
  const safeCopy = new Uint8Array(raw.byteLength);
  safeCopy.set(raw);
  void writer.write(safeCopy).then(() => writer.close());
  const buf = await new Response(cs.readable).arrayBuffer();
  return new Uint8Array(buf);
}

function uint8ToBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

export async function generateSampleDte52Png(): Promise<Uint8Array> {
  const d = getSampleDte52Data();
  const width = 920;
  const height = 640;
  const rgb = new Uint8Array(width * height * 3);
  // White document background
  rgb.fill(255);

  const setPixel = (x: number, y: number, r: number, g: number, b: number) => {
    if (x < 0 || y < 0 || x >= width || y >= height) return;
    const i = (y * width + x) * 3;
    rgb[i] = r;
    rgb[i + 1] = g;
    rgb[i + 2] = b;
  };

  const fillRect = (x: number, y: number, w: number, h: number, r: number, g: number, b: number) => {
    const x2 = Math.min(width, x + w);
    const y2 = Math.min(height, y + h);
    for (let yy = Math.max(0, y); yy < y2; yy++) {
      for (let xx = Math.max(0, x); xx < x2; xx++) {
        setPixel(xx, yy, r, g, b);
      }
    }
  };

  const strokeRect = (x: number, y: number, w: number, h: number, t: number, r: number, g: number, b: number) => {
    fillRect(x, y, w, t, r, g, b);
    fillRect(x, y + h - t, w, t, r, g, b);
    fillRect(x, y, t, h, r, g, b);
    fillRect(x + w - t, y, t, h, r, g, b);
  };

  const drawText = (text: string, x: number, y: number, scale: number, r: number, g: number, b: number) => {
    const clean = sanitizeAscii(text);
    let cx = x;
    for (const ch of clean) {
      const glyph = FONT_5X7[ch] ?? FONT_5X7[' '];
      for (let row = 0; row < 7; row++) {
        for (let col = 0; col < 5; col++) {
          if (glyph[row][col] === '1') {
            fillRect(cx + col * scale, y + row * scale, scale, scale, r, g, b);
          }
        }
      }
      cx += 6 * scale;
    }
  };

  // Outer border
  strokeRect(18, 18, width - 36, height - 36, 3, 15, 23, 42);

  // Header strip
  fillRect(34, 34, 520, 96, 241, 245, 249);
  drawText('ACEROS DEL SUR (FICTICIO)', 52, 50, 3, 15, 23, 42);
  drawText(`RUT EMISOR: ${d.emisor_rut}`, 52, 82, 2, 51, 65, 85);
  drawText('PROVEEDOR ACEROS Y ENFIERRADURA', 52, 104, 2, 71, 85, 105);

  // SII Red Box
  strokeRect(574, 34, 312, 96, 4, 220, 38, 38);
  drawText(`R.U.T.: ${d.emisor_rut}`, 612, 48, 2, 185, 28, 28);
  drawText('GUIA DE DESPACHO ELECTRONICA', 590, 72, 1, 185, 28, 28);
  drawText(`DTE 52  FOLIO: ${d.folio_dte}`, 596, 94, 2, 185, 28, 28);

  // Metadata block (Res. Ex. SII 144)
  fillRect(34, 150, 852, 178, 248, 250, 252);
  strokeRect(34, 150, 852, 178, 2, 203, 213, 225);
  drawText('DATOS OBLIGATORIOS RES. EX. SII 144', 52, 166, 2, 180, 83, 9);
  drawText(`FECHA EMISION: ${d.fecha_emision}`, 52, 196, 2, 15, 23, 42);
  drawText(`ORDEN COMPRA REF: ${d.oc_referencia}`, 500, 196, 2, 15, 23, 42);
  drawText(`RECEPTOR: ${d.receptor_obra}`, 52, 224, 2, 30, 41, 59);
  drawText(`DIRECCION: ${d.receptor_direccion}`, 52, 248, 2, 51, 65, 85);
  fillRect(48, 272, 824, 42, 254, 243, 199);
  drawText(`PATENTE: ${d.patente}`, 62, 286, 2, 15, 23, 42);
  drawText(`CHOFER: ${d.chofer_nombre}`, 290, 286, 2, 15, 23, 42);
  drawText(`RUT: ${d.chofer_rut}`, 640, 286, 2, 15, 23, 42);

  // Transportista row
  drawText(`RUT TRANSPORTISTA: ${d.rut_transportista}`, 52, 344, 2, 51, 65, 85);

  // Items table
  fillRect(34, 378, 852, 36, 15, 23, 42);
  drawText('DESCRIPCION DEL MATERIAL', 52, 390, 2, 255, 255, 255);
  drawText('CANTIDAD', 580, 390, 2, 255, 255, 255);
  drawText('UNIDAD', 730, 390, 2, 255, 255, 255);

  strokeRect(34, 414, 852, 72, 2, 148, 163, 184);
  drawText(d.items[0].descripcion, 52, 438, 2, 15, 23, 42);
  // Highlighted partial quantity (105 vs 120)
  fillRect(566, 426, 118, 44, 254, 226, 226);
  drawText(`${d.items[0].cantidad}`, 602, 438, 3, 185, 28, 28);
  drawText(d.items[0].unidad, 730, 438, 2, 15, 23, 42);

  // Notes footer
  fillRect(34, 510, 852, 82, 241, 245, 249);
  strokeRect(34, 510, 852, 82, 1, 203, 213, 225);
  drawText('OBSERVACIONES:', 52, 526, 2, 15, 23, 42);
  drawText('DESPACHO PARCIAL EN OBRA. OC-1001 PEDIDO: 120 PAQUETES.', 52, 550, 2, 71, 85, 105);
  drawText('FALTANTE DETECTABLE: 15 PAQUETES (12,5%)', 52, 570, 2, 185, 28, 28);

  // Build raw scanlines with filter byte 0 per row
  const stride = width * 3;
  const raw = new Uint8Array(height * (1 + stride));
  for (let y = 0; y < height; y++) {
    const rowStart = y * (1 + stride);
    raw[rowStart] = 0;
    raw.set(rgb.subarray(y * stride, (y + 1) * stride), rowStart + 1);
  }

  const ihdr = new Uint8Array(13);
  writeU32BE(ihdr, 0, width);
  writeU32BE(ihdr, 4, height);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 2; // RGB color type
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const compressed = await zlibDeflate(raw);
  const sig = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdrChunk = pngChunk('IHDR', ihdr);
  const idatChunk = pngChunk('IDAT', compressed);
  const iendChunk = pngChunk('IEND', new Uint8Array(0));

  const out = new Uint8Array(sig.length + ihdrChunk.length + idatChunk.length + iendChunk.length);
  let pos = 0;
  for (const part of [sig, ihdrChunk, idatChunk, iendChunk]) {
    out.set(part, pos);
    pos += part.length;
  }
  return out;
}

export async function getSampleDte52Payload() {
  const bytes = await generateSampleDte52Png();
  const base64 = uint8ToBase64(bytes);
  return {
    data: getSampleDte52Data(),
    mime_type: 'image/png' as const,
    image_base64: base64,
    image_data_url: `data:image/png;base64,${base64}`,
  };
}
