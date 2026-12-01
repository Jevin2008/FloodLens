/**
 * Generates a valid uncompressed RGB GeoTIFF (EPSG:4326) in memory from an
 * HTMLCanvasElement so the GeoTIFF upload/georeferencing workflow can be
 * demonstrated and tested locally without external satellite credentials.
 */
export function buildSyntheticWgs84GeoTiff(
  canvas: HTMLCanvasElement,
  bbox: [number, number, number, number] // [west, south, east, north]
): Blob {
  const width = canvas.width;
  const height = canvas.height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas context unavailable for GeoTIFF generation.');

  const rgba = ctx.getImageData(0, 0, width, height).data;
  const pixelBytes = width * height * 3;
  const rgb = new Uint8Array(pixelBytes);
  for (let i = 0, j = 0; i < rgba.length; i += 4, j += 3) {
    rgb[j] = rgba[i];
    rgb[j + 1] = rgba[i + 1];
    rgb[j + 2] = rgba[i + 2];
  }

  const [west, south, east, north] = bbox;
  const scaleX = (east - west) / width;
  const scaleY = (north - south) / height;

  // TIFF Header (8 bytes) + Pixel data + Extra tag arrays + 13 IFD entries
  const numEntries = 13;
  const headerSize = 8;
  const ifdOffset = headerSize + pixelBytes;
  const ifdSize = 2 + numEntries * 12 + 4;
  const extraOffset = ifdOffset + ifdSize;

  // Extra arrays:
  // BitsPerSample: 3 x uint16 = 6 bytes
  // ModelPixelScaleTag (33550): 3 x float64 = 24 bytes
  // ModelTiepointTag (33922): 6 x float64 = 48 bytes
  // GeoKeyDirectoryTag (34735): 16 x uint16 = 32 bytes
  const extraSize = 6 + 24 + 48 + 32;
  const totalSize = extraOffset + extraSize;

  const buf = new ArrayBuffer(totalSize);
  const view = new DataView(buf);
  const bytes = new Uint8Array(buf);

  // Little-endian TIFF header "II", 42, IFD0 offset
  bytes[0] = 0x49;
  bytes[1] = 0x49;
  view.setUint16(2, 42, true);
  view.setUint32(4, ifdOffset, true);

  // Copy RGB pixel bytes
  bytes.set(rgb, headerSize);

  const bpsOffset = extraOffset;
  const scaleOffset = bpsOffset + 6;
  const tieOffset = scaleOffset + 24;
  const geoKeyOffset = tieOffset + 48;

  // Write extra data
  view.setUint16(bpsOffset, 8, true);
  view.setUint16(bpsOffset + 2, 8, true);
  view.setUint16(bpsOffset + 4, 8, true);

  view.setFloat64(scaleOffset, scaleX, true);
  view.setFloat64(scaleOffset + 8, scaleY, true);
  view.setFloat64(scaleOffset + 16, 0, true);

  // Tiepoint (0, 0, 0) -> (west, north, 0)
  view.setFloat64(tieOffset, 0, true);
  view.setFloat64(tieOffset + 8, 0, true);
  view.setFloat64(tieOffset + 16, 0, true);
  view.setFloat64(tieOffset + 24, west, true);
  view.setFloat64(tieOffset + 32, north, true);
  view.setFloat64(tieOffset + 40, 0, true);

  // GeoKeyDirectory: Header(1,1,0,3) + GTModelTypeGeoKey(1024=2 Geographic)
  // + GTRasterTypeGeoKey(1025=1 Area) + GeographicTypeGeoKey(2048=4326 WGS84)
  const geoKeys = [
    1, 1, 0, 3,
    1024, 0, 1, 2,
    1025, 0, 1, 1,
    2048, 0, 1, 4326
  ];
  geoKeys.forEach((k, idx) => view.setUint16(geoKeyOffset + idx * 2, k, true));

  // Write IFD entries sorted by ascending tag ID
  let pos = ifdOffset;
  view.setUint16(pos, numEntries, true);
  pos += 2;

  const writeTag = (tag: number, type: number, count: number, valueOrOffset: number) => {
    view.setUint16(pos, tag, true);
    view.setUint16(pos + 2, type, true);
    view.setUint32(pos + 4, count, true);
    if (type === 3 && count === 1) {
      view.setUint16(pos + 8, valueOrOffset, true);
      view.setUint16(pos + 10, 0, true);
    } else {
      view.setUint32(pos + 8, valueOrOffset, true);
    }
    pos += 12;
  };

  writeTag(256, 4, 1, width); // ImageWidth
  writeTag(257, 4, 1, height); // ImageLength
  writeTag(258, 3, 3, bpsOffset); // BitsPerSample
  writeTag(259, 3, 1, 1); // Compression = None
  writeTag(262, 3, 1, 2); // PhotometricInterpretation = RGB
  writeTag(273, 4, 1, headerSize); // StripOffsets
  writeTag(277, 3, 1, 3); // SamplesPerPixel
  writeTag(278, 4, 1, height); // RowsPerStrip
  writeTag(279, 4, 1, pixelBytes); // StripByteCounts
  writeTag(284, 3, 1, 1); // PlanarConfiguration = Chunky
  writeTag(33550, 12, 3, scaleOffset); // ModelPixelScaleTag
  writeTag(33922, 12, 6, tieOffset); // ModelTiepointTag
  writeTag(34735, 3, geoKeys.length, geoKeyOffset); // GeoKeyDirectoryTag

  view.setUint32(pos, 0, true); // Next IFD = 0

  return new Blob([buf], { type: 'image/tiff' });
}
