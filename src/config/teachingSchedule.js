// src/config/teachingSchedule.js
//
// Teaching hours for the teacher-bound Render keep-alive (item 1).
//
// The window is defined in Pakistan Standard Time (Asia/Karachi, UTC+5, no
// daylight saving) so it stays correct even if the teacher's device is set to a
// different timezone:
//
//   Monday-Friday, 11:00-18:00 PKT   -> keep the signaling server awake
//   anything else                    -> let Render spin the service down
//
// Outside the window a free Render instance goes idle after ~15 minutes, which
// is exactly what we want: 5 days x 7 hours = 35 hours/week (~150 h/month)
// instead of ~744 h/month for a 24/7 ping.

export const TEACHING_TIME_ZONE = 'Asia/Karachi';
export const TEACHING_START_HOUR = 11; // 11:00 PKT
export const TEACHING_END_HOUR = 18; // 18:00 PKT (exclusive)
export const TEACHING_WEEKDAYS = [1, 2, 3, 4, 5]; // Monday-Friday
const PAKISTAN_UTC_OFFSET_MINUTES = 5 * 60;
const WEEKDAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

/**
 * Wall-clock time in Pakistan for a given Date, independent of the device
 * timezone. Uses Intl when available and falls back to a fixed UTC+5 shift.
 * @returns {{weekday: number, hour: number, minute: number}} weekday 0 = Sunday
 */
export const getPakistanTimeParts = (date = new Date()) => {
  if (typeof Intl !== 'undefined' && typeof Intl.DateTimeFormat === 'function') {
    try {
      const formatter = new Intl.DateTimeFormat('en-US', {
        timeZone: TEACHING_TIME_ZONE,
        hour12: false,
        weekday: 'short',
        hour: '2-digit',
        minute: '2-digit',
      });
      const parts = formatter.formatToParts(date).reduce((acc, part) => {
        acc[part.type] = part.value;
        return acc;
      }, {});
      const weekday = WEEKDAY_NAMES.indexOf(parts.weekday);
      const hour = Number(parts.hour) % 24; // Intl may render midnight as "24"
      const minute = Number(parts.minute);
      if (weekday !== -1 && Number.isFinite(hour) && Number.isFinite(minute)) {
        return { weekday, hour, minute };
      }
    } catch (error) {
      /* fall through to the fixed-offset calculation below */
    }
  }
  const shifted = new Date(date.getTime() + PAKISTAN_UTC_OFFSET_MINUTES * 60 * 1000);
  return {
    weekday: shifted.getUTCDay(),
    hour: shifted.getUTCHours(),
    minute: shifted.getUTCMinutes(),
  };
};

/** True inside Monday-Friday 11:00-18:00 PKT. */
export const isWithinTeachingWindow = (date = new Date()) => {
  const { weekday, hour } = getPakistanTimeParts(date);
  if (!TEACHING_WEEKDAYS.includes(weekday)) return false;
  return hour >= TEACHING_START_HOUR && hour < TEACHING_END_HOUR;
};

/** e.g. "Mon-Fri, 11:00-18:00 PKT" - shown in the teacher tools UI. */
export const TEACHING_WINDOW_LABEL = 'Mon-Fri, 11:00-18:00 PKT';
