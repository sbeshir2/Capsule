// WeatherIcon.jsx - a small line drawing for the weather: sun, cloud, rain or snow
import { weatherKind } from '../weather.js';

export default function WeatherIcon({ code, size = 56 }) {
  const kind = weatherKind(code);
  const common = {
    width: size, height: size, viewBox: '0 0 64 64', fill: 'none', stroke: 'currentColor',
    strokeWidth: 2.2, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true
  };
  const cloud = <path d="M20 46h26a10 10 0 0 0 0-20 14 14 0 0 0-27-2 11 11 0 0 0 1 22z" />;

  if (kind === 'sun') {
    return (
      <svg {...common}>
        <circle cx="32" cy="32" r="11" />
        {[0, 45, 90, 135, 180, 225, 270, 315].map(a => (
          <path key={a} d="M32 8v7" transform={`rotate(${a} 32 32)`} />
        ))}
      </svg>
    );
  }
  if (kind === 'cloud') {
    return (
      <svg {...common}>
        <circle cx="22" cy="22" r="8" />
        <path d="M22 8v3M10 22H7M13.5 13.5l-2-2M30.5 13.5l2-2" />
        {cloud}
      </svg>
    );
  }
  return (
    <svg {...common}>
      <path d="M20 40h26a10 10 0 0 0 0-20 14 14 0 0 0-27-2 11 11 0 0 0 1 22z" />
      {kind === 'snow'
        ? <path d="M22 50v.5M32 54v.5M42 50v.5M27 58v.5M37 58v.5" strokeWidth="3.4" />
        : <path d="M22 48l-3 7M32 48l-3 7M42 48l-3 7" />}
    </svg>
  );
}
