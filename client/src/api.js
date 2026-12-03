// api.js - every request the React app makes to the Express server.
// Each function returns the JSON the server sends back, or throws an
// Error with a readable message if something went wrong.

async function request(path, options = {}) {
  const res = await fetch(path, {
    credentials: 'same-origin',               // send the session cookie
    headers: options.body ? { 'Content-Type': 'application/json' } : undefined,
    ...options
  });

  // Not logged in (or the session ran out) -> back to the login page
  if (res.status === 401) {
    window.location.assign('/login.html');
    throw new Error('Please log in again.');
  }

  let data = null;
  try { data = await res.json(); } catch { /* no JSON body */ }

  if (!res.ok) {
    throw new Error((data && data.error) || 'Something went wrong. Please try again.');
  }
  return data;
}

// Who is logged in: { id, username, email }
export const getMe = () => request('/api/me');

// The closet
export const getItems = () => request('/api/items');
export const addItem = item =>
  request('/api/items', { method: 'POST', body: JSON.stringify(item) });
export const updateItem = (id, item) =>
  request(`/api/items/${id}`, { method: 'PUT', body: JSON.stringify(item) });
export const deleteItem = id =>
  request(`/api/items/${id}`, { method: 'DELETE' });
// Only the piece's notes - the rest of the piece stays as it is
export const saveNotes = (id, notes) =>
  request(`/api/items/${id}/notes`, { method: 'PATCH', body: JSON.stringify({ notes }) });

const send = (method, body) => ({ method, body: body === undefined ? undefined : JSON.stringify(body) });

// Saved outfits: { outfit_id, name, occasion, item_ids }
export const getOutfits = () => request('/api/outfits');
export const addOutfit = outfit => request('/api/outfits', send('POST', outfit));
export const updateOutfit = (id, outfit) => request(`/api/outfits/${id}`, send('PUT', outfit));
export const deleteOutfit = id => request(`/api/outfits/${id}`, send('DELETE'));

// Wearing: logs pieces as worn on a day ("YYYY-MM-DD"); with outfit_id it
// also goes on the planner for that day. Returns { logged, items }.
export const wearPieces = (date, itemIds, outfitId) =>
  request('/api/wear', send('POST', { date, item_ids: itemIds, outfit_id: outfitId || undefined }));
// [{ item_id, wears, last_worn }] since a day
export const getWears = since => request(`/api/wears?since=${since}`);

// Planner: { events: [{ event_id, date, title, time }], plans: [{ date, outfit_id }] }
export const getPlanner = (from, to) => request(`/api/planner?from=${from}&to=${to}`);
export const addEvent = event => request('/api/planner/events', send('POST', event));
export const deleteEvent = id => request(`/api/planner/events/${id}`, send('DELETE'));
export const planOutfit = (date, outfitId) => request(`/api/planner/plans/${date}`, send('PUT', { outfit_id: outfitId }));
export const clearPlan = date => request(`/api/planner/plans/${date}`, send('DELETE'));

// Wishlist: { items, moved_count }
export const getWishlist = () => request('/api/wishlist');
export const addWish = wish => request('/api/wishlist', send('POST', wish));
export const updateWish = (id, wish) => request(`/api/wishlist/${id}`, send('PUT', wish));
export const setPriceAlert = (id, on) => request(`/api/wishlist/${id}/alert`, send('PATCH', { on }));
export const moveWishToCloset = id => request(`/api/wishlist/${id}/move`, send('POST'));
export const deleteWish = id => request(`/api/wishlist/${id}`, send('DELETE'));
