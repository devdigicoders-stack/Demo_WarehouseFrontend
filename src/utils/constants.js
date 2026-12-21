export const APP_NAME = 'Warehouse Management Software'
const dynamicLanApi =
  typeof window !== 'undefined' && window.location?.hostname
    ? `http://${window.location.hostname}:8000/api`
    : 'http://localhost:8000/api'
export const API_BASE_URL = import.meta.env.VITE_API_URL || dynamicLanApi
