function stripLeadingZeros(str) {
  if (!/^\d+$/.test(str)) return null;
  return str.replace(/^0+/, '') || '0';
}

/**
 * Cocokkan nilai hasil scan ke daftar items:
 * 1. item.barcode === nilai (trim, apa adanya)
 * 2. item.code === nilai (trim, apa adanya)
 * 3. Jika nilai numerik, bandingkan item.code numerik tanpa nol di depan
 */
export function matchScannedBarcode(items, rawValue) {
  const value = String(rawValue ?? '').trim();
  if (!value || !Array.isArray(items) || items.length === 0) {
    return null;
  }

  for (const item of items) {
    if (item.barcode != null && String(item.barcode).trim() === value) {
      return { item, matchedBy: 'barcode' };
    }
  }

  for (const item of items) {
    if (item.code != null && String(item.code).trim() === value) {
      return { item, matchedBy: 'code' };
    }
  }

  const strippedValue = stripLeadingZeros(value);
  if (strippedValue !== null) {
    for (const item of items) {
      if (item.code == null) continue;
      const trimmedCode = String(item.code).trim();
      const strippedCode = stripLeadingZeros(trimmedCode);
      if (strippedCode !== null && strippedCode === strippedValue) {
        return { item, matchedBy: 'code_numeric' };
      }
    }
  }

  return null;
}
