// ── Config ──────────────────────────────────────────────────────────────────
// Uses Open-Meteo (free, no API key needed) for weather
// Uses GIPHY public beta key (replace with your own for production)
const GIPHY_KEY = 'dc6zaTOxFJmzC';

// ── State ────────────────────────────────────────────────────────────────────
let unit = 'F';
let currentData = null; // { city, country, lat, lon, current, forecast }

// ── SelectedAreas class ───────────────────────────────────────────────────────
class SelectedAreas {
  constructor() {
    this.areas = JSON.parse(localStorage.getItem('nimbus_saved') || '[]');
  }

  save() {
    localStorage.setItem('nimbus_saved', JSON.stringify(this.areas));
  }

  add(area) {
    if (!this.areas.find(a => a.city === area.city && a.country === area.country)) {
      this.areas.push({ ...area, lastUpdated: new Date().toISOString() });
      this.save();
    }
  }

  remove(city, country) {
    this.areas = this.areas.filter(a => !(a.city === city && a.country === country));
    this.save();
  }

  has(city, country) {
    return !!this.areas.find(a => a.city === city && a.country === country);
  }

  updateArea(city, country, data) {
    const idx = this.areas.findIndex(a => a.city === city && a.country === country);
    if (idx !== -1) {
      this.areas[idx] = { ...this.areas[idx], ...data, lastUpdated: new Date().toISOString() };
      this.save();
    }
  }

  getAll() { return [...this.areas]; }
}

const savedAreas = new SelectedAreas();

// ── Geocoding via Open-Meteo ──────────────────────────────────────────────────
async function geocodeLocation(query) {
  const url = `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(query)}&count=1&language=en&format=json`;
  const res = await fetch(url);
  if (!res.ok) throw new Error('Geocoding failed');
  const data = await res.json();
  if (!data.results || data.results.length === 0) throw new Error('Location not found. Try a different city name.');
  return data.results[0];
}

// ── Fetch weather via Open-Meteo ─────────────────────────────────────────────
async function fetchWeather(lat, lon) {
  const url = `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}` +
    `&current=temperature_2m,apparent_temperature,weather_code,wind_speed_10m,relative_humidity_2m,visibility,surface_pressure,uv_index` +
    `&daily=weather_code,temperature_2m_max,temperature_2m_min` +
    `&timezone=auto&forecast_days=7&wind_speed_unit=mph`;
  const res = await fetch(url);
  if (!res.ok) throw new Error('Weather fetch failed');
  return res.json();
}

// ── Process weather data ──────────────────────────────────────────────────────
function processWeather(raw) {
  const c = raw.current;
  const d = raw.daily;
  return {
    tempC: c.temperature_2m,
    feelsC: c.apparent_temperature,
    humidity: c.relative_humidity_2m,
    windMph: c.wind_speed_10m,
    visibilityM: c.visibility,
    pressure: c.surface_pressure,
    uv: c.uv_index,
    code: c.weather_code,
    forecast: d.time.map((day, i) => ({
      day,
      code: d.weather_code[i],
      maxC: d.temperature_2m_max[i],
      minC: d.temperature_2m_min[i],
    })),
  };
}

// ── Temperature conversion ───────────────────────────────────────────────────
function toUnit(c) {
  return unit === 'F' ? Math.round(c * 9/5 + 32) : Math.round(c);
}
function unitLabel() { return unit === 'F' ? '°F' : '°C'; }

// ── WMO Weather Code → emoji + label ─────────────────────────────────────────
function wmoInfo(code) {
  if (code === 0) return { icon: '☀️', label: 'clear sky', bg: 'rgba(251,191,36,0.08)', glow: 'rgba(251,191,36,0.12)' };
  if (code <= 2) return { icon: '⛅', label: 'partly cloudy', bg: 'rgba(148,163,184,0.06)', glow: 'rgba(148,163,184,0.10)' };
  if (code === 3) return { icon: '☁️', label: 'overcast', bg: 'rgba(100,116,139,0.06)', glow: 'rgba(100,116,139,0.10)' };
  if (code <= 49) return { icon: '🌫️', label: 'foggy', bg: 'rgba(203,213,225,0.05)', glow: 'rgba(203,213,225,0.08)' };
  if (code <= 59) return { icon: '🌦️', label: 'drizzle', bg: 'rgba(79,142,255,0.07)', glow: 'rgba(79,142,255,0.10)' };
  if (code <= 69) return { icon: '🌧️', label: 'rain', bg: 'rgba(79,142,255,0.07)', glow: 'rgba(79,142,255,0.12)' };
  if (code <= 79) return { icon: '🌨️', label: 'snow', bg: 'rgba(186,230,253,0.06)', glow: 'rgba(186,230,253,0.10)' };
  if (code <= 82) return { icon: '⛈️', label: 'rain showers', bg: 'rgba(79,142,255,0.10)', glow: 'rgba(79,142,255,0.15)' };
  if (code <= 86) return { icon: '🌨️', label: 'snow showers', bg: 'rgba(186,230,253,0.06)', glow: 'rgba(186,230,253,0.10)' };
  if (code <= 99) return { icon: '⛈️', label: 'thunderstorm', bg: 'rgba(139,92,246,0.08)', glow: 'rgba(139,92,246,0.14)' };
  return { icon: '🌡️', label: 'unknown', bg: 'rgba(100,116,139,0.06)', glow: 'rgba(100,116,139,0.10)' };
}

// ── GIPHY ────────────────────────────────────────────────────────────────────
async function fetchGiphy(weatherLabel) {
  try {
    const q = encodeURIComponent(weatherLabel + ' weather');
    const url = `https://api.giphy.com/v1/gifs/search?api_key=${GIPHY_KEY}&q=${q}&limit=10&rating=g`;
    const res = await fetch(url);
    const data = await res.json();
    if (data.data && data.data.length > 0) {
      const pick = data.data[Math.floor(Math.random() * Math.min(5, data.data.length))];
      return pick.images.downsized_medium.url;
    }
  } catch (e) { /* silent fail */ }
  return null;
}

// ── Render main weather ───────────────────────────────────────────────────────
function renderMain(data) {
  const info = wmoInfo(data.current.code);

  document.getElementById('cityName').textContent = data.city;
  document.getElementById('cityCountry').textContent = data.country;
  document.getElementById('heroIcon').textContent = info.icon;
  document.getElementById('heroTemp').textContent = toUnit(data.current.tempC) + unitLabel();
  document.getElementById('heroDesc').textContent = info.label;
  document.getElementById('statFeels').textContent = toUnit(data.current.feelsC) + unitLabel();
  document.getElementById('statHumidity').textContent = data.current.humidity + '%';
  document.getElementById('statWind').textContent = Math.round(data.current.windMph) + ' mph';
  document.getElementById('statVis').textContent = (data.current.visibilityM / 1000).toFixed(1) + ' km';
  document.getElementById('statPressure').textContent = Math.round(data.current.pressure) + ' hPa';
  document.getElementById('statUV').textContent = data.current.uv ?? '—';

  // hero glow
  const hero = document.getElementById('weatherHero');
  hero.style.setProperty('--hero-glow', info.glow);

  // save button state
  updateSaveButton();

  // forecast
  const grid = document.getElementById('forecastGrid');
  grid.innerHTML = '';
  data.current.forecast.forEach((f, i) => {
    const fi = wmoInfo(f.code);
    const dayLabel = i === 0 ? 'Today' : new Date(f.day + 'T12:00:00').toLocaleDateString('en-US', { weekday: 'short' });
    const el = document.createElement('div');
    el.className = 'forecast-card anim';
    el.style.animationDelay = (i * 0.04) + 's';
    el.innerHTML = `
      <div class="day">${dayLabel}</div>
      <div class="icon">${fi.icon}</div>
      <div class="high">${toUnit(f.maxC)}${unitLabel()}</div>
      <div class="low">${toUnit(f.minC)}${unitLabel()}</div>
    `;
    grid.appendChild(el);
  });

  document.getElementById('mainWeather').classList.add('visible');
  document.getElementById('forecastSection').classList.add('visible');

  // giphy
  fetchGiphy(info.label).then(url => {
    if (url) {
      document.getElementById('giphyImg').src = url;
      document.getElementById('giphySection').classList.add('visible');
    }
  });
}

// ── Search handler ────────────────────────────────────────────────────────────
async function handleSearch() {
  const query = document.getElementById('searchInput').value.trim();
  if (!query) return;

  hideError();
  showLoading(true);
  document.getElementById('giphySection').classList.remove('visible');

  try {
    const geo = await geocodeLocation(query);
    const raw = await fetchWeather(geo.latitude, geo.longitude);
    const processed = processWeather(raw);

    currentData = {
      city: geo.name,
      country: geo.country || '',
      lat: geo.latitude,
      lon: geo.longitude,
      current: processed,
    };

    renderMain(currentData);
  } catch (err) {
    showError(err.message || 'Something went wrong. Please try again.');
  } finally {
    showLoading(false);
  }
}

// ── Save / unsave ─────────────────────────────────────────────────────────────
function toggleSave() {
  if (!currentData) return;
  const { city, country } = currentData;

  if (savedAreas.has(city, country)) {
    savedAreas.remove(city, country);
  } else {
    savedAreas.add({
      city, country,
      lat: currentData.lat,
      lon: currentData.lon,
      tempC: currentData.current.tempC,
      code: currentData.current.code,
    });
  }

  updateSaveButton();
  renderSaved();
}

function updateSaveButton() {
  if (!currentData) return;
  const isSaved = savedAreas.has(currentData.city, currentData.country);
  const btn = document.getElementById('saveBtn');
  const label = document.getElementById('saveBtnLabel');
  btn.className = 'save-btn' + (isSaved ? ' saved' : '');
  label.textContent = isSaved ? 'Saved' : 'Save area';
}

// ── Render saved cards ────────────────────────────────────────────────────────
function renderSaved() {
  const areas = savedAreas.getAll();
  const section = document.getElementById('savedSection');
  const grid = document.getElementById('savedGrid');

  if (areas.length === 0) {
    section.classList.remove('visible');
    return;
  }

  section.classList.add('visible');
  grid.innerHTML = '';

  areas.forEach((a, i) => {
    const info = wmoInfo(a.code || 0);
    const ts = a.lastUpdated ? new Date(a.lastUpdated).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }) : '—';

    const el = document.createElement('div');
    el.className = 'saved-card anim';
    el.style.animationDelay = (i * 0.05) + 's';
    el.id = `saved-${i}`;
    el.innerHTML = `
      <div class="saved-card-top">
        <div>
          <div class="saved-card-name">${a.city}</div>
          <div class="saved-card-country">${a.country}</div>
        </div>
        <button class="remove-btn" title="Remove" onclick="removeArea('${a.city}','${a.country}'); event.stopPropagation();">×</button>
      </div>
      <div class="saved-card-body">
        <div>
          <div class="saved-temp">${toUnit(a.tempC || 0)}${unitLabel()}</div>
          <div class="saved-desc">${info.label}</div>
        </div>
        <div class="saved-icon">${info.icon}</div>
      </div>
      <div class="saved-timestamp">Updated ${ts}</div>
    `;
    el.addEventListener('click', () => loadSavedArea(a));
    grid.appendChild(el);
  });
}

function removeArea(city, country) {
  savedAreas.remove(city, country);
  renderSaved();
  if (currentData && currentData.city === city) updateSaveButton();
}

async function loadSavedArea(area) {
  document.getElementById('searchInput').value = area.city;
  showLoading(true);
  hideError();
  document.getElementById('giphySection').classList.remove('visible');
  try {
    const raw = await fetchWeather(area.lat, area.lon);
    const processed = processWeather(raw);
    currentData = {
      city: area.city,
      country: area.country,
      lat: area.lat,
      lon: area.lon,
      current: processed,
    };
    renderMain(currentData);
  } catch(e) {
    showError('Could not load weather for ' + area.city);
  } finally {
    showLoading(false);
  }
}

// ── Refresh all saved ─────────────────────────────────────────────────────────
async function refreshSaved() {
  const areas = savedAreas.getAll();
  await Promise.all(areas.map(async a => {
    try {
      const raw = await fetchWeather(a.lat, a.lon);
      const p = processWeather(raw);
      savedAreas.updateArea(a.city, a.country, { tempC: p.tempC, code: p.code });
    } catch(_) {}
  }));
  renderSaved();
}

// ── Unit toggle ───────────────────────────────────────────────────────────────
function setUnit(u) {
  unit = u;
  document.getElementById('btnF').classList.toggle('active', u === 'F');
  document.getElementById('btnC').classList.toggle('active', u === 'C');
  if (currentData) renderMain(currentData);
  renderSaved();
}

// ── UI helpers ────────────────────────────────────────────────────────────────
function showLoading(v) {
  document.getElementById('loadingOverlay').classList.toggle('visible', v);
}

function showError(msg) {
  const el = document.getElementById('errorMsg');
  el.textContent = msg;
  el.classList.add('visible');
}

function hideError() {
  document.getElementById('errorMsg').classList.remove('visible');
}

// ── Init ─────────────────────────────────────────────────────────────────────
document.getElementById('searchInput').addEventListener('keydown', e => {
  if (e.key === 'Enter') handleSearch();
});

renderSaved();
