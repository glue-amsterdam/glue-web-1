export const config = {
  supabaseUrl: process.env.NEXT_PUBLIC_SUPABASE_URL as string,
  supabaseAnonKey: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY as string,
  cityName: process.env.NEXT_PUBLIC_MAIN_CITY_GLUE_EVENT as string,
  bucketName: process.env.NEXT_PUBLIC_BUCKET as string,
  cityBoundWest: process.env.NEXT_PUBLIC_CITY_BOUNDS_WEST as string,
  cityBoundEast: process.env.NEXT_PUBLIC_CITY_BOUNDS_EAST as string,
  cityBoundNorth: process.env.NEXT_PUBLIC_CITY_BOUNDS_NORTH as string,
  cityBoundSouth: process.env.NEXT_PUBLIC_CITY_BOUNDS_SOUTH as string,
  cityCenterLng: process.env.NEXT_PUBLIC_CITY_CENTER_LNG as string,
  cityCenterLat: process.env.NEXT_PUBLIC_CITY_CENTER_LAT as string,
  countryPreFix: process.env.NEXT_PUBLIC_COUNTRY_PRE_FIX as string,
  mapboxAccesToken: process.env.NEXT_PUBLIC_MAPBOX_ACCESS_TOKEN as string,
  baseUrl: process.env.NEXT_PUBLIC_SITE_URL as string,
  baseApiUrl: process.env.NEXT_PUBLIC_API_URL as string,
  adminEmails: process.env.NEXT_PUBLIC_ADMIN_EMAILS as string,
  baseEmail:
    (process.env.NEXT_PUBLIC_BASE_EMAIL as string) || "onboarding@resend.dev",
  mediaBaseUrl:
    (process.env.NEXT_PUBLIC_MEDIA_BASE_URL as string) ||
    `${process.env.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/public/${process.env.NEXT_PUBLIC_BUCKET}/`,
  gtmId: process.env.NEXT_PUBLIC_GTM_ID ?? "",
};

/* 
cityName => GLUE cityName used all across the website
baseUrl => The base URL of the website
baseApiUrl => The base API URL of the website
adminEmails => The admin emails of the website
baseEmail => The base email of the website

cityBoundWest => The west boundary of the city
cityBoundEast => The east boundary of the city
cityBoundNorth => The north boundary of the city
cityBoundSouth => The south boundary of the city
cityCenterLng => The longitude of the city center
cityCenterLat => The latitude of the city center
countryPreFix => The country prefix of the website
mapboxAccesToken => The Mapbox access token
mediaBaseUrl => Base URL prepended to bucket-relative media keys (trailing slash included).
  Read once from NEXT_PUBLIC_MEDIA_BASE_URL; falls back to the Supabase public bucket URL.
  Change this single value to point media at a custom S3/CDN domain.
gtmId => Google Tag Manager container ID from NEXT_PUBLIC_GTM_ID. Empty string when unset (no GTM).
*/