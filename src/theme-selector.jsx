import { Select } from './controls.jsx';
import { themes } from './themes.js';

const options = themes.map(({ id, label }) => [id, label]);

export function ThemeSelector({ value, onChange }) {
  return (
    <div className="theme-control">
      <Select id="theme" label="Тема оформления" options={options} value={value} onChange={onChange}
        icon={(
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="M12 3a9 9 0 1 0 0 18h1a2 2 0 0 0 1.4-3.4 2 2 0 0 1 1.4-3.4H18a3 3 0 0 0 3-3c0-4.5-4-8.2-9-8.2Z" />
            <path d="M7 11h.01M10 7h.01M15 7h.01M18 10h.01" />
          </svg>
        )} />
    </div>
  );
}
