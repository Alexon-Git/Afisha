# Vercel Demo Implementation Guide

**Status:** Ready for deployment  
**Branch:** `deploy/vercel-preview`  
**Timeline:** 2-3 days for full setup

## 📋 What Works

✅ **Fully Functional**
- Next.js public site (home, /events, /events/[id], /blog)
- React CRA admin panel (/admin/login, event CRUD)
- FastAPI backend APIs (create, update, publish, filters)
- PostgreSQL database with 30 demo events preloaded
- Image uploads via `/api/upload`
- Event publication workflow (draft → verified → published)
- Password protection for demo access
- noindex, nofollow for SEO isolation

⚠️ **Intentionally Disabled**
- User registration (demo_admin only)
- Import worker (long-running task >60s, serverless incompatible)
- Real payments integration
- Яндекс РСЯ real ads (placeholder only)
- Email notifications (optional, can add Resend later)

## 🏗️ Architecture

```
Vercel (Frontend)              Railway.app (Backend)         Neon (Database)
├─ Next.js public site        ├─ FastAPI backend           ├─ PostgreSQL 17
├─ React Admin (/admin)       ├─ Uvicorn server            └─ Alembic migrations
└─ Static assets              └─ Image storage (local)      
                              
DNS: demo.afisha-business.ru → Vercel
API: /api/* → Railway backend
```

## 🚀 Deployment Steps

### Step 1: Create Cloud Accounts (30 min)

1. **Vercel Pro** ($20/month)
   - https://vercel.com
   - Sign up with GitHub
   - Verify email and payment method

2. **Railway.app** ($5/month)
   - https://railway.app
   - Connect GitHub account
   - Create new project

3. **Neon** (Free PostgreSQL)
   - https://console.neon.tech
   - Sign up with GitHub
   - Create project "afisha-demo"
   - Copy connection string (looks like: postgresql://user:pass@db.neon.tech/afisha_demo)

### Step 2: Configure Backend (Railway)

1. Connect this repository to Railway
2. Create new service from GitHub repo
3. Set environment variables in Railway:
   ```
   DATABASE_URL=postgresql://...@db.neon.tech/afisha_demo?sslmode=require
   SECRET_KEY=generate-random-32-char-string
   ADMIN_PASSWORD=demo_admin_2025_password
   IS_DEMO=true
   DEMO_PASSWORD=партнёры2025
   CORS_ORIGINS=https://demo.afisha-business.ru,https://*.vercel.app
   ```

4. Set build command:
   ```
   cd backend && pip install -r requirements.txt
   ```

5. Set start command:
   ```
   cd backend && alembic upgrade head && python seed_demo.py && uvicorn app.main:app --host 0.0.0.0 --port 8039
   ```

6. Configure port: **8039** (public)

### Step 3: Configure Frontend (Vercel)

1. Import repository into Vercel
2. Framework: **Next.js**
3. Build command: `cd public && npm ci && npm run build`
4. Output directory: `public/.next`
5. Install command: (default)
6. Environment variables:
   ```
   NEXT_PUBLIC_API_BASE=/api
   NEXT_PUBLIC_DEMO=true
   NEXT_PUBLIC_DEMO_PASSWORD=партнёры2025
   ```

7. Rewrites in `vercel.json` (already configured):
   ```json
   "rewrites": [
     {
       "source": "/api/:path*",
       "destination": "https://railway-backend-url.up.railway.app/api/:path*"
     }
   ]
   ```

   Replace `railway-backend-url.up.railway.app` with actual Railway URL

### Step 4: Configure Domain

1. Buy or use existing domain: `demo.afisha-business.ru`
2. Add in Vercel:
   - Project settings → Domains
   - Add custom domain
   - Configure DNS records (Vercel will show exact records)

3. HTTPS certificate:
   - Vercel manages automatically
   - Takes 10-20 minutes to activate

### Step 5: Password Protection (Vercel)

1. Project settings → Protection
2. Enable password protection
3. Set password: `партнёры2025`

This protects public/ and admin routes from web crawler access.

## 📝 Configuration Files

- **vercel.json** — Next.js build config and rewrites
- **.env.demo** — Environment template
- **backend/Dockerfile.demo** — Docker image for Railway
- **docker-compose.demo.yml** — Local testing before deploy

## 🧪 Local Testing Before Deploy

```bash
# 1. Copy and configure .env.demo
cp .env.demo backend/.env.demo

# 2. Build and run locally with Docker Compose
docker-compose -f docker-compose.demo.yml up

# 3. Wait for PostgreSQL and backend to be healthy
# Backend will:
# - Run migrations
# - Seed 30 demo events
# - Start API on http://localhost:8039

# 4. Test backend
curl http://localhost:8039/health
curl http://localhost:8039/api/events/

# 5. In another terminal, test frontend
cd public
npm ci
npm run dev
# Visit http://localhost:3001

# 6. Test admin
# Navigate to http://localhost:3001/admin
# Login: demo_admin / demo_admin_2025_password
```

## 🔍 Cost Breakdown

| Service | Plan | Cost | Notes |
|---------|------|------|-------|
| **Vercel** | Pro | $20/mo | Required for password protection |
| **Railway** | Hobby | $5/mo | 512MB RAM, sufficient for demo |
| **Neon** | Free | $0 | 3 hours compute/month (plenty for demo) |
| **Domain** | - | $0-100/yr | Optional, can use Vercel domain |
| **Total** | | **$25/mo** | All features working |

## ⏱️ Timeline

- **Day 1**: Infrastructure setup (4-6h)
  - Create accounts
  - Configure Railway backend
  - Database migrations & seed
  
- **Day 2**: Frontend deployment (4-6h)
  - Deploy to Vercel
  - Configure domain
  - API rewrites testing
  
- **Day 3**: Testing & documentation (2-4h)
  - Full end-to-end test
  - Share access with partners
  - Create partner documentation

## 🔗 Important Links

After deployment, you'll have:

- **Public site:** https://demo.afisha-business.ru
- **Admin panel:** https://demo.afisha-business.ru/admin
- **API health:** https://backend-url.up.railway.app/health
- **Vercel dashboard:** https://vercel.com/dashboard
- **Railway dashboard:** https://railway.app/dashboard
- **Neon console:** https://console.neon.tech

## 📊 What Partners See

Partners get:
- Password-protected link: `https://demo.afisha-business.ru`
- Shared password: `партнёры2025`
- Full access to:
  - Event catalog with filters
  - Blog articles
  - Admin panel (demonstrated by owner)
  - Form to submit event/ad applications

## ⚠️ Important Limitations

1. **Neon Free: 3 hours compute/month**
   - Plenty for demo (mostly idle)
   - Track usage in Neon console
   - Upgrade to Scale ($19/mo) if needed

2. **Railway Hobby: 512MB RAM**
   - Sufficient for demo traffic
   - Upgrade to Standard ($10/mo) if slow

3. **Cold start: 1-3 seconds**
   - First request after idle is slower
   - Vercel cron job can keep alive (optional)

4. **No import worker**
   - Worker tasks >60 seconds don't work on serverless
   - Use pre-seeded 30 demo events instead

## 🛠️ Maintenance

After deployment:

1. **Monitor**: Check Railway/Vercel dashboards weekly
2. **Update demo**: Modify seed_demo.py and redeploy
3. **Update content**: Use admin panel like production
4. **Stop demo**: Delete Vercel/Railway projects ($0 cost)

## 📞 Support

Questions or issues?
- Check Railway logs: `railway.app/dashboard` → Logs
- Check Vercel logs: `vercel.com/dashboard` → Deployments
- Backend logs available at Railway console
- Database status: Neon console health check

---

**Next Step:** Create accounts above and begin Step 2 configuration.
