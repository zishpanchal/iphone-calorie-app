# Quick Start Guide

## 🚀 Get Up and Running in 2 Minutes

### 1. Install Dependencies (if not done yet)
```bash
npm install
```

### 2. Start the Development Server
```bash
npm start
```

This will open the Expo developer tools in your browser.

### 3. Run on Your Device

#### Option A: iPhone (Physical Device)
1. Install **Expo Go** from the App Store
2. Scan the QR code shown in your terminal with your iPhone camera
3. The app will open in Expo Go

#### Option B: iOS Simulator (requires Xcode on Mac)
1. Press `i` in the terminal
2. Simulator will launch automatically

#### Option C: Run in Browser
1. Press `w` in the terminal
2. App opens in your default browser

---

## 📱 Try the App

Once running:

1. **Home Screen** shows:
   - Today's total calories
   - List of logged foods
   - Macro breakdown (protein, carbs, fat)

2. **Tap "+ Add Food"** to:
   - Search for foods
   - Add them to your daily log

3. **Search** is currently using mock data
   - Try searching for "boiled chicken"
   - Real API integration coming next!

---

## 🛠 Development Commands

```bash
npm start          # Start dev server
npm run ios        # Run on iOS
npm run android    # Run on Android
npm run web        # Run in browser
npx tsc --noEmit   # Check for TypeScript errors
```

---

## 📝 What to Build Next

Check the [README.md](README.md) for the full project plan and next steps.

Key priorities:
1. Integrate a real nutrition API (Nutritionix, USDA, etc.)
2. Add serving size adjustments
3. Persist data with AsyncStorage
4. Add date navigation for viewing past days

---

## 🆘 Common Issues

**Metro bundler not starting?**
```bash
npm start -- --reset-cache
```

**Port already in use?**
```bash
npm start -- --port 8081
```

**Can't connect from phone?**
- Make sure your phone and computer are on the same WiFi network
- Check if firewall is blocking Expo

**TypeScript errors?**
```bash
npx tsc --noEmit
```

---

Happy coding! 🎉
