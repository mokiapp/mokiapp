# ByZen Bot

ByZen Bot is a premium Telegram top-up platform for MLBB diamonds, PUBG UC, Free Fire diamonds, Telegram Stars, Telegram Premium, and donation services.

## Design Philosophy

ByZen follows premium design principles inspired by Apple, Linear, Stripe, Revolut, and Notion:

- **Modern & Trustworthy**: Clean, professional aesthetic that builds user confidence
- **Minimalistic**: Purposeful elements with no unnecessary decorations
- **Premium Quality**: Deep Violet primary, Soft Gold secondary, Deep Navy background
- **Consistent System**: 8px spacing scale, unified typography, cohesive component library
- **User-Centric**: Minimal thinking required, clear hierarchy, instant understanding

## Architecture

### Frontend
- **Design System**: Professional CSS variables with spacing, typography, colors, shadows
- **Component Library**: Unified components (cards, buttons, navigation, dialogs, inputs)
- **Typography**: Inter font with clear hierarchy (12px-30px scale)
- **Visual Style**: Dark premium theme with soft glows and smooth transitions

### Backend
- **Clean Architecture**: Modular structure with separation of concerns
- **Scalable Codebase**: Reusable components, no duplicated logic
- **Error Handling**: Comprehensive validation and graceful fallbacks
- **Configuration**: Environment-based with no hardcoded values

### Telegram Bot
- **Start Flow**: Configurable image, welcome message, and action buttons
- **Premium Experience**: Primary CTA opens Mini App, secondary opens channel
- **Best Practices**: Follows Telegram Web App guidelines

## Stack

- Node.js + Express
- Telegraf Telegram bot
- Knex with SQLite for development and PostgreSQL for production
- Telegram Web App frontend served from `public/`
- Configurable reseller API adapter

## Quick Start

```bash
npm install

npm run migrate
npm run seed

npm run dev
npx localtunnel --port 3000 --subdomain byzenapp
```

Set your real `BOT_TOKEN`, `ADMIN_TELEGRAM_IDS`, `ADMIN_API_TOKEN`, and reseller credentials in `.env`.

## Configuration

### Start Flow
Customize the bot start experience:

```env
START_IMAGE_URL=https://example.com/welcome-image.jpg
START_WELCOME_TEXT=Welcome to Byzen.\nBuy products quickly and conveniently through our Mini App.
START_CHANNEL_URL=https://t.me/your_channel
START_CHANNEL_BUTTON_TEXT=📢 Yangiliklar kanali
START_PRIMARY_BUTTON_TEXT=🛍 Xaridni boshlash
```

## Commands

- `/start` Opens premium start flow with image, welcome message, and action buttons
- `/profile` Shows wallet and referral details
- `/wallet` Starts a manual deposit request
- `/games` Opens categories and products
- `/orders` Shows recent orders
- `/promo CODE` Redeems a promo code
- `/admin` Opens the Telegram admin panel

## Admin API

Admin HTTP routes require:

```http
x-admin-token: your ADMIN_API_TOKEN
```

Useful endpoints:

- `GET /api/admin/users`
- `GET /api/admin/orders`
- `POST /api/admin/products`
- `PATCH /api/admin/products/:id`
- `POST /api/admin/promos`
- `POST /api/admin/broadcast`

## Production Notes

Use PostgreSQL by setting:

```env
DB_CLIENT=pg
DATABASE_URL=postgres://user:password@host:5432/byzen
```

Run behind Nginx/Caddy with HTTPS. Set `PUBLIC_URL` to your real domain so Telegram Web App and webhook links are correct.

## Design Standards

All components follow:
- **8px spacing system** for consistent layout
- **Unified typography scale** for clear hierarchy
- **Premium color palette** for visual consistency
- **Soft shadows and transitions** for polished feel
- **Clean, elevated cards** for information hierarchy
- **Floating navigation** with capsule active tab
