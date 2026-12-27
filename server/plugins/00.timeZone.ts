import { LEAGUE_TIME_ZONE } from '~/utils/timeZone'

// The league runs on German time. Day, season and year boundaries use utils/timeZone
// explicitly; this makes everything else on the server (pages rendered here, dates
// formatted without a zone, logs) show German time too, like the players' browsers,
// whatever zone the host runs in. Set TZ in the environment to override it.
export default defineNitroPlugin(() => {
  if (!process.env.TZ) process.env.TZ = LEAGUE_TIME_ZONE
})
