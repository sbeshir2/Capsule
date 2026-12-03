// weather.js - the forecast for Today and the Planner.
//
// Uses the browser's location (only after the user taps "Use my location")
// and the free Open-Meteo forecast (no account or key). The location is
// rounded to about 1 km before it's sent, and the forecast is kept for 30
// minutes so moving between screens doesn't ask again.
//
// useWeather() -> { status, data, enable }
//   status: 'off' (not turned on yet) | 'loading' | 'ready' | 'error'
//   data:   { now: { temp, code, label },
//             days:  { 'YYYY-MM-DD': { high, low, rain, code, label } },
//             hours: { 'YYYY-MM-DD': [{ hour, temp, rain, code }] } }
//   enable(): asks for the location and loads the forecast
import { useCallback, useEffect, useState } from 'react';

const ALLOWED_KEY = 'capsule.weather';        // localStorage: 'on' once allowed
const CACHE_KEY = 'capsule.weather.cache';    // sessionStorage: { at, data }
const CACHE_MS = 30 * 60 * 1000;

const read = (store, key) => { try { return store.getItem(key); } catch { return null; } };
const write = (store, key, value) => { try { store.setItem(key, value); } catch { /* private mode */ } };

// Open-Meteo weather codes -> words
export function weatherLabel(code) {
  if (code === 0) return 'Sunny';
  if (code === 1) return 'Mostly sunny';
  if (code === 2) return 'Partly cloudy';
  if (code === 3) return 'Cloudy';
  if (code === 45 || code === 48) return 'Foggy';
  if (code >= 51 && code <= 57) return 'Drizzle';
  if ((code >= 61 && code <= 67) || (code >= 80 && code <= 82)) return 'Rain';
  if ((code >= 71 && code <= 77) || code === 85 || code === 86) return 'Snow';
  if (code >= 95) return 'Storms';
  return 'Clear';
}
// 'sun' | 'cloud' | 'rain' | 'snow' - which little picture to draw
export function weatherKind(code) {
  if (code <= 1) return 'sun';
  if (code <= 48) return 'cloud';
  if ((code >= 71 && code <= 77) || code === 85 || code === 86) return 'snow';
  return 'rain';
}

function position() {
  return new Promise((resolve, reject) => {
    if (!navigator.geolocation) return reject(new Error('This browser can’t share its location.'));
    navigator.geolocation.getCurrentPosition(p => resolve(p.coords),
      () => reject(new Error('Location is turned off for this site.')),
      { maximumAge: 60 * 60 * 1000, timeout: 15000 });
  });
}

async function fetchForecast() {
  const cached = JSON.parse(read(sessionStorage, CACHE_KEY) || 'null');
  if (cached && Date.now() - cached.at < CACHE_MS) return cached.data;

  const c = await position();
  const params = new URLSearchParams({
    latitude: c.latitude.toFixed(2),
    longitude: c.longitude.toFixed(2),
    current: 'temperature_2m,weather_code',
    hourly: 'temperature_2m,precipitation_probability,weather_code',
    daily: 'weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max',
    temperature_unit: 'fahrenheit',
    timezone: 'auto',
    forecast_days: '10'
  });
  const res = await fetch(`https://api.open-meteo.com/v1/forecast?${params}`);
  if (!res.ok) throw new Error('The forecast didn’t load.');
  const json = await res.json();

  const days = {};
  json.daily.time.forEach((date, i) => {
    const code = json.daily.weather_code[i];
    days[date] = {
      high: Math.round(json.daily.temperature_2m_max[i]),
      low: Math.round(json.daily.temperature_2m_min[i]),
      rain: json.daily.precipitation_probability_max[i] ?? 0,
      code, label: weatherLabel(code)
    };
  });
  const hours = {};
  json.hourly.time.forEach((t, i) => {
    const [date, clock] = t.split('T');
    (hours[date] = hours[date] || []).push({
      hour: Number(clock.slice(0, 2)),
      temp: Math.round(json.hourly.temperature_2m[i]),
      rain: json.hourly.precipitation_probability[i] ?? 0,
      code: json.hourly.weather_code[i]
    });
  });
  const data = {
    now: { temp: Math.round(json.current.temperature_2m), code: json.current.weather_code,
           label: weatherLabel(json.current.weather_code) },
    days, hours
  };
  write(sessionStorage, CACHE_KEY, JSON.stringify({ at: Date.now(), data }));
  return data;
}

export function useWeather() {
  const allowed = read(localStorage, ALLOWED_KEY) === 'on';
  const [state, setState] = useState({ status: allowed ? 'loading' : 'off', data: null, error: '' });

  const load = useCallback(() => {
    setState(s => ({ ...s, status: 'loading', error: '' }));
    fetchForecast()
      .then(data => setState({ status: 'ready', data, error: '' }))
      .catch(err => setState({ status: 'error', data: null, error: err.message }));
  }, []);

  useEffect(() => { if (allowed) load(); }, [allowed, load]);

  const enable = useCallback(() => {
    write(localStorage, ALLOWED_KEY, 'on');
    load();
  }, [load]);

  return { ...state, enable };
}

// One-line advice for a day's weather ("Cool and mostly dry. One light layer is enough.")
export function weatherAdvice(day) {
  if (!day) return '';
  const feel = day.high < 40 ? 'Cold' : day.high < 55 ? 'Chilly' : day.high < 68 ? 'Cool' : day.high < 80 ? 'Warm' : 'Hot';
  const wet = day.rain >= 60 ? 'with rain likely' : day.rain >= 30 ? 'with a chance of rain' : 'and mostly dry';
  const tip = day.high < 40 ? 'Bundle up: a warm coat and closed shoes.'
    : day.high < 55 ? 'Wear a real coat today.'
    : day.high < 68 ? 'One light layer is enough.'
    : day.high < 80 ? 'No jacket needed.' : 'Keep it light and breathable.';
  const rainTip = day.rain >= 60 ? ' Skip the suede and light shoes.' : '';
  return `${feel} ${wet}. ${tip}${rainTip}`;
}
