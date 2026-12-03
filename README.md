# Capsule

A digital closet app. Users can register and log in, then add, view, edit and delete the clothes in their closet. The app also has a wishlist, an outfit builder and a planner.

Built with Node.js, Express, express-session, MySQL and a React front end.

## How to run it

1. **Install packages** (for the server and the React app):
   ```
   npm run setup
   ```
2. **Create the database.** Open `schema.sql` in MySQL Workbench and run it. This creates the `capsule_db` database and its tables.
3. **Create a `.env` file** in the project folder with your MySQL login:
   ```
   DB_HOST=localhost
   DB_PORT=3306
   DB_USER=root
   DB_PASSWORD=your_mysql_password
   DB_NAME=capsule_db
   SESSION_SECRET=any_long_random_phrase
   ```
4. **Build the React app:**
   ```
   npm run build
   ```
5. **Start the server:**
   ```
   npm start
   ```
6. Open **http://localhost:3000/register.html**, create an account and log in.

"Continue with Google" needs Google API keys, so please use the Register form to test.

## Where the requirements are

| Requirement | Where |
|---|---|
| Pages hidden before login | `requireLoginForApp` in `server.js` protects `/app`. Every `/api` route returns 401 without a session. |
| Create | `POST /api/items`, `/api/wishlist`, `/api/outfits`, `/api/planner/events` |
| Read | `GET /api/items`, `/api/wishlist`, `/api/outfits`, `/api/planner` |
| Update | `PUT /api/items/:id`, `/api/wishlist/:id`, `/api/outfits/:id`, `/api/planner/plans/:date` |
| Delete | `DELETE /api/items/:id`, `/api/wishlist/:id`, `/api/outfits/:id` |
| CSS | `public/styles.css`, `public/quiz.css`, `client/src/styles.css`, `client/src/pages.css` |
