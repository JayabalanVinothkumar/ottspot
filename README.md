# Where to Watch (ottspot)

Type a movie, actor or director. See when the movie came out in theatres, its IMDb rating, and where you can stream it. India comes first, Germany second, then every other country.

Live app: **https://jayabalanvinothkumar.github.io/ottspot/**

- React, TypeScript and Vite, with no backend
- Installable app (PWA): manifest, maskable icons and a service worker
- Glass theme by default, with a "Solid dark" option in Settings
- Data from TMDB (search, cast, posters, release dates, where-to-watch data from JustWatch) and OMDb (IMDb rating)
- Your API keys are kept only on your device, in the app's Settings screen

## 1. Get the API keys (free)

### TMDB
1. Sign up at https://www.themoviedb.org/signup and confirm your e-mail.
2. Open https://www.themoviedb.org/settings/api.
3. Click **Create** (or "Request an API key"), choose **Developer**, accept the terms and fill in the short form. For the app URL, use `https://jayabalanvinothkumar.github.io/ottspot/` and choose "personal use".
4. Copy the **API Key** (32 characters). The longer **API Read Access Token** also works.

### OMDb
1. Open https://www.omdbapi.com/apikey.aspx.
2. Choose **FREE (1,000 daily limit)**, enter your e-mail and submit.
3. Click the activation link in the e-mail. The key (8 characters) is in that same e-mail.

### Enter them in the app
Open the app, go to **Settings**, paste both keys and tap **Save and check keys**. The keys stay in that browser on that device only. On a new phone or browser, enter them again.

## 2. Publish on GitHub Pages (one time)

1. On GitHub, open the repository **JayabalanVinothkumar/ottspot**.
2. Go to **Settings › Pages**.
3. Under **Build and deployment › Source**, choose **GitHub Actions**.
4. Open the **Actions** tab. If the "Deploy to GitHub Pages" run failed before Pages was switched on, open it and click **Re-run all jobs**. Otherwise make any commit to `main`.
5. After about a minute, the app is live at https://jayabalanvinothkumar.github.io/ottspot/.

Every push to `main` builds, tests and publishes the app again. The build stops if anything that looks like an API key is found in the code or in the built files.

## 3. Install it on Android

1. Open https://jayabalanvinothkumar.github.io/ottspot/ in **Chrome**.
2. Tap the **⋮** menu, then **Install app** (or **Add to Home screen › Install**). Settings also shows an **Install app** button when Chrome allows it.
3. The app opens full screen from its home-screen icon.

On an iPhone, open the site in Safari, tap **Share** and then **Add to Home Screen**.

## How the data is handled

- **Order**: India, then Germany, then other countries. Countries other than India and Germany are collapsed, can be searched, and are labelled "VPN needed". A note says that using a VPN may break the service's terms.
- **Groups**: Netflix first, then Free, Free with ads, Subscription, Rent and Buy. Plans of the same service with and without ads are merged into one entry that keeps the ad label.
- **Services**: whatever TMDB returns is shown; no service list is hard-coded. The **Open** button uses the service's own search page for a few well-known services (see `src/lib/links.ts`). Every other service opens the TMDB watch page.
- **Release dates**: theatrical dates come from TMDB types 2 and 3. An announced OTT date comes only from TMDB type 4, dated today or later, and the platform is shown when TMDB's note names it. Without one, the app shows "No OTT date announced in our data" with a web-search button. You can save your own date and source link, marked "added by me". The app never guesses or calculates a date.
- **Missing data** shows as "Unknown".
- **Caching**: availability is kept for 12 hours and shows when it was last checked; "Check again" refreshes it. IMDb ratings are kept for 7 days to stay within OMDb's 1,000-a-day limit.
- **OTT calendar** (OTT tab): choose Tamil, Malayalam, Telugu or Hindi to see OTT releases week by week, from two weeks ago to two months ahead; "Show 4 earlier weeks" and "Show 4 later weeks" extend that, up to a year each way. It lists movies in that language with a TMDB digital release date in that window. India's date is shown first; if India has none, Germany's, then another country's. Each movie shows the platform when TMDB's note names one, or which services already stream it in India. Dates you saved yourself appear too, marked "added by me". The calendar is kept for 6 hours; Refresh checks again. TMDB's digital dates are often incomplete for Indian films, so a **Waiting for an OTT date** list shows that language's releases from the last 10 weeks that aren't streaming in India yet and have no OTT date in TMDB, each with a web-search button. Add a date you find on the movie's screen and it moves into the calendar, marked "added by me".
- **News OTT dates**: TMDB rarely has Indian OTT dates in time, so the GitHub Actions workflow `.github/workflows/ott-news.yml` reads Indian news headlines from Google News RSS every Monday and Thursday (and on demand from the Actions tab). `scripts/lib/ottHeadlines.mjs` keeps only headlines that name one movie, one platform and an exact day; lists, series, and "expected" or "likely" dates are skipped. When headlines disagree, the most-reported date wins. Results go to `public/data/ott-news.json` (facts and source links only), which is checked by `npm run check:news`; the workflow then commits and redeploys. No AI and no API keys are involved. The app labels these dates "From news" with their sources, attaches them to TMDB's entry when both agree, and shows both with "Sources give different dates" when they don't.
- **Watchlist**: stored on the device. Add movies with the bookmark next to any movie (search, OTT calendar, waiting list, an actor's or director's list) or in the Watchlist tab: search and tap Add, or paste a list (one title per line, year optional). Titles TMDB doesn't know are saved by title, shown with any news OTT dates, and looked up again each time the app opens. Each saved movie shows where it streams in India and Germany, or where to rent or buy it. Each time the app opens, saved movies are checked again, and new services or new OTT dates in India or Germany are highlighted.
- **Errors**: missing or wrong keys, rate limits and being offline each show a clear message, and saved data is shown where there is some.

## Develop

```bash
npm install
npm run dev        # local server
npm test           # logic tests
npm run build      # production build into dist/
npm run check:keys # scan for API keys
```

---

Movie data and images from [TMDB](https://www.themoviedb.org/). Streaming data from [JustWatch](https://www.justwatch.com/) via TMDB. IMDb ratings via [OMDb](https://www.omdbapi.com/). This product uses the TMDB API but is not endorsed or certified by TMDB.
