/**
 * Checks whether a given coordinate (lat, lng) or polygon centroid falls inside
 * known thick forest / heavy canopy / low-satellite-visibility regions across India,
 * or outside India's general bounding box.
 */

const INDIA_BOUNDS = {
  minLat: 6.5,
  maxLat: 37.2,
  minLng: 68.0,
  maxLng: 97.5
};

// Major dense forest & heavy canopy regions in India where optical satellite
// imagery has frequent cloud cover or canopy occlusion for ground-level motion.
const DENSE_FOREST_ZONES = [
  {
    name: 'Western Ghats / Kodagu (Coorg) & Wayanad Canopy',
    minLat: 11.2, maxLat: 13.5, minLng: 75.2, maxLng: 76.6,
    reason: 'Dense coffee-estate shade trees, evergreen forest canopy, and monsoon cloud cover.'
  },
  {
    name: 'Nilgiris / Bandipur / Nagarhole Forest Belt',
    minLat: 11.0, maxLat: 12.2, minLng: 76.0, maxLng: 77.2,
    reason: 'Thick deciduous and evergreen forest cover limits direct optical satellite view.'
  },
  {
    name: 'Malnad / Uttara Kannada / Shimoga Dense Forest',
    minLat: 13.5, maxLat: 15.6, minLng: 74.2, maxLng: 75.6,
    reason: 'Heavy tree canopy and seasonal fog/clouds reduce real-time satellite visibility.'
  },
  {
    name: 'Northeast India / Assam / Arunachal Dense Forest',
    minLat: 24.5, maxLat: 29.0, minLng: 91.5, maxLng: 97.0,
    reason: 'Thick sub-tropical forest canopy and persistent cloud cover.'
  },
  {
    name: 'Central India / Bastar / Gadchiroli Forest Belt',
    minLat: 18.0, maxLat: 20.8, minLng: 79.8, maxLng: 82.5,
    reason: 'Dense sal and teak forest canopy obscures ground movement from satellites.'
  },
  {
    name: 'Sundarbans Mangrove & Delta Canopy',
    minLat: 21.5, maxLat: 22.5, minLng: 88.2, maxLng: 89.2,
    reason: 'Dense mangrove cover and coastal cloud cover limit optical tracking.'
  },
  {
    name: 'Himalayan High-Altitude / Terai Forest Belt',
    minLat: 29.0, maxLat: 32.5, minLng: 76.5, maxLng: 80.5,
    reason: 'Steep terrain shadows, pine canopy, and cloud cover affect live optical data.'
  }
];

function getCentroid(coordinates) {
  if (!Array.isArray(coordinates) || coordinates.length === 0) return null;
  let latSum = 0;
  let lngSum = 0;
  for (const pt of coordinates) {
    latSum += Number(pt[0]);
    lngSum += Number(pt[1]);
  }
  return {
    lat: latSum / coordinates.length,
    lng: lngSum / coordinates.length
  };
}

function checkSatelliteCoverage(coordinates) {
  const center = getCentroid(coordinates);
  if (!center) {
    return {
      inIndia: false,
      hasWarning: true,
      level: 'warning',
      zoneName: 'Invalid Area',
      message: 'Please draw a valid farm boundary on the map.'
    };
  }

  const inIndia =
    center.lat >= INDIA_BOUNDS.minLat &&
    center.lat <= INDIA_BOUNDS.maxLat &&
    center.lng >= INDIA_BOUNDS.minLng &&
    center.lng <= INDIA_BOUNDS.maxLng;

  if (!inIndia) {
    return {
      inIndia: false,
      hasWarning: true,
      level: 'warning',
      zoneName: 'Outside India Coverage',
      message: 'Selected location is outside India. Please select a farm or plantation within India.'
    };
  }

  for (const zone of DENSE_FOREST_ZONES) {
    if (
      center.lat >= zone.minLat &&
      center.lat <= zone.maxLat &&
      center.lng >= zone.minLng &&
      center.lng <= zone.maxLng
    ) {
      return {
        inIndia: true,
        hasWarning: true,
        level: 'warning',
        zoneName: zone.name,
        message: `Thick forest / canopy warning (${zone.name}): ${zone.reason} Optical satellite alone may miss animals under tree cover. Pair with a ground motion/thermal camera sensor for 24/7 reliability.`
      };
    }
  }

  return {
    inIndia: true,
    hasWarning: false,
    level: 'ok',
    zoneName: 'Open Farmland Visibility',
    message: 'Clear satellite base map visibility. Active 24/7 boundary monitoring with sensor/camera feed supported.'
  };
}

module.exports = { checkSatelliteCoverage, getCentroid };
