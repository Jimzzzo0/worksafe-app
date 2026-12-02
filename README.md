## WorkSafe 裁罰地圖

首頁可瀏覽裁罰雇主點位、避雷指數分級與各縣市統計。點擊公司或搜尋後的定位圖釘，可在公司頁查看計分方式、裁罰原文及求職建議。AI 分析可接收自訂提問。

先依後端專案的整合說明啟動 PostgreSQL、地圖後端及 FastAPI，再於本專案執行。

```powershell
npm ci
npm run build:web
npm run serve:integrated
```

網頁使用同一個入口連到地圖與 AI，預設地圖後端為本機 8080，AI 為本機 8000。下載後請先完成後端說明中的資料匯入與座標快照建立。Groq 金鑰只填在後端 `ai-service/.env`。若用手機測試，將 `.env.example` 複製成 `.env` 並填入手機可連線的 URL。

開啟 http://127.0.0.1:8765/ 。後端設定、門牌匯入及避雷計分細節見 [WorkSafe 整合說明](https://github.com/hxywchxuvanessai/database/blob/main/docs/worksafe-integration.md)。

# Welcome to your Expo app 👋

This is an [Expo](https://expo.dev) project created with [`create-expo-app`](https://www.npmjs.com/package/create-expo-app).

## Get started

1. Install dependencies

   ```bash
   npm install
   ```

2. Start the app

   ```bash
   npx expo start
   ```

In the output, you'll find options to open the app in a

- [development build](https://docs.expo.dev/develop/development-builds/introduction/)
- [Android emulator](https://docs.expo.dev/workflow/android-studio-emulator/)
- [iOS simulator](https://docs.expo.dev/workflow/ios-simulator/)
- [Expo Go](https://expo.dev/go), a limited sandbox for trying out app development with Expo

You can start developing by editing the files inside the **src/app** directory. This project uses [file-based routing](https://docs.expo.dev/router/introduction).

## Get a fresh project

When you're ready, run:

```bash
npm run reset-project
```

This command will move the starter code to the **example** directory and create a blank **src/app** directory where you can start developing.

### Other setup steps

- To set up ESLint for linting, run `npx expo lint`, or follow our guide on ["Using ESLint and Prettier"](https://docs.expo.dev/guides/using-eslint/)
- If you'd like to set up unit testing, follow our guide on ["Unit Testing with Jest"](https://docs.expo.dev/develop/unit-testing/)
- Learn more about the TypeScript setup in this template in our guide on ["Using TypeScript"](https://docs.expo.dev/guides/typescript/)

## Learn more

To learn more about developing your project with Expo, look at the following resources:

- [Expo documentation](https://docs.expo.dev/): Learn fundamentals, or go into advanced topics with our [guides](https://docs.expo.dev/guides).
- [Learn Expo tutorial](https://docs.expo.dev/tutorial/introduction/): Follow a step-by-step tutorial where you'll create a project that runs on Android, iOS, and the web.

## Join the community

Join our community of developers creating universal apps.

- [Expo on GitHub](https://github.com/expo/expo): View our open source platform and contribute.
- [Discord community](https://chat.expo.dev): Chat with Expo users and ask questions.
