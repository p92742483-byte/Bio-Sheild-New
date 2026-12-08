/**
 * Ray-casting Point-in-Polygon check for the farmer's marked satellite boundary.
 * Ensures only detections inside the farmer's approved polygon trigger alerts.
 */
function isPointInPolygon(lat, lng, polygon) {
  if (!Array.isArray(polygon) || polygon.length < 3) return false;
  const x = Number(lat);
  const y = Number(lng);
  if (Number.isNaN(x) || Number.isNaN(y)) return false;

  let inside = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const xi = Number(polygon[i][0]);
    const yi = Number(polygon[i][1]);
    const xj = Number(polygon[j][0]);
    const yj = Number(polygon[j][1]);

    const intersect =
      yi > y !== yj > y &&
      x < ((xj - xi) * (y - yi)) / (yj - yi + 1e-12) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

module.exports = { isPointInPolygon };
