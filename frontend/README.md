This is a [Next.js](https://nextjs.org) project bootstrapped with [`create-next-app`](https://nextjs.org/docs/app/api-reference/cli/create-next-app).

## Getting Started

First, run the development server:

```bash
npm run dev
# or
yarn dev
# or
pnpm dev
# or
bun dev
```

Open [http://localhost:3000](http://localhost:3000) with your browser to see the result.

## API and Telegram sign-in

The frontend proxies `/api/*` requests to the Flask backend. Set `BACKEND_URL` if the API is not running at `http://127.0.0.1:5000`. To enable Telegram login and candidate registration, set `NEXT_PUBLIC_TELEGRAM_BOT_USERNAME` to the bot username (without the `@`) in `frontend/.env.local`. Configure the matching bot token as `TELEGRAM_BOT_TOKEN` on the backend, and link the frontend domain to that bot with `/setdomain` in [@BotFather](https://t.me/BotFather). Restart the Next.js server after changing environment values.

```env
BACKEND_URL=http://127.0.0.1:5000
NEXT_PUBLIC_TELEGRAM_BOT_USERNAME=your_bot_username
```

You can start editing the page by modifying `app/page.tsx`. The page auto-updates as you edit the file.

This project uses [`next/font`](https://nextjs.org/docs/app/building-your-application/optimizing/fonts) to automatically optimize and load [Geist](https://vercel.com/font), a new font family for Vercel.

## Learn More

To learn more about Next.js, take a look at the following resources:

- [Next.js Documentation](https://nextjs.org/docs) - learn about Next.js features and API.
- [Learn Next.js](https://nextjs.org/learn) - an interactive Next.js tutorial.

You can check out [the Next.js GitHub repository](https://github.com/vercel/next.js) - your feedback and contributions are welcome!

## Deploy on Vercel

The easiest way to deploy your Next.js app is to use the [Vercel Platform](https://vercel.com/new?utm_medium=default-template&filter=next.js&utm_source=create-next-app&utm_campaign=create-next-app-readme) from the creators of Next.js.

Check out our [Next.js deployment documentation](https://nextjs.org/docs/app/building-your-application/deploying) for more details.
