# SIGMA Browser

SIGMA Browser is a premium, lightweight private browser built with **Electron**, featuring smart media detection, a custom ad/tracker blocker shield, and a native high-speed downloader.

---

## 🌟 Key Features

### 1. Advanced HLS/M3U8 Media Extraction Pipeline
* **Automatic Media Snooping**: Real-time interception of video network streams (including `.m3u8` master and media playlists) as well as DOM-based media tags.
* **Variant Playlist Parser**: Parses master playlists and fetches quality playlists in the background to calculate exact video durations.
* **Pre-download Size Estimation**: Estimates the download size of each quality representation (e.g. `1080P — 877 MB`, `720P — 284 MB`) before downloading.
* **Quality Selector**: Elegant quality dropdown inside the media download sheet.
* **Template Filtration**: Intelligent filtering of template-based stream files (like `_TPL_` placeholders) to prevent broken downloads.
* **DRM & Encryption Check**: Warns and blocks encrypted/protected streams to respect digital rights.

### 2. High-Speed Downloader
* **FFmpeg Muxer**: Muxes and merges HLS/DASH streams into standard, playable `.mp4` files locally using an embedded `ffmpeg-static` runner.
* **Real-time HLS Progress**: Reads FFmpeg CLI output to report exact download progress percentage, downloaded megabytes, and speeds.
* **Direct Downloads**: Routes direct MP4/MP3 media resources through Electron's native concurrent download queue.

### 3. Protection & Shield
* **Ad & Tracker Blocker**: Integrates an ad-blocking engine matching domains against StevenBlack hosts files.
* **Interactive Shield**: Control protection globally or on a per-site basis through the toolbar shield toggle.

### 4. Custom Home Widgets
* **Responsive Recently Visited list**: Clean glassmorphism cards on the homepage with an option to delete items directly from the history database.

---

## 🛠️ Tech Stack
* **Framework**: [Electron](https://www.electronjs.org/)
* **Languages**: Vanilla JavaScript, HTML5, CSS3
* **Libraries**: `ffmpeg-static`

---

## 🚀 How to Install, Build, and Run

This project supports running directly from source code (for development) or compiling into a standalone, portable Windows application installer (`.exe`) that runs with zero dependencies.

---

### 💻 Developer Guide (Running from Source)

#### Prerequisites
Ensure you have [Node.js](https://nodejs.org/) installed on your machine.

#### Setup Instructions
1. Clone this repository or download the source files.
2. In the project directory, install all required packages:
   ```bash
   npm install
   ```
3. Start the application in development mode:
   ```bash
   npm start
   ```

---

### 📦 Compiling the Portable Executable (EXE)

To compile the application into a single, standalone executable package (similar to an installer/installer package) for distribution:

1. Run the build-package command:
   ```bash
   npm run package
   ```
2. Once complete, navigate to the newly created `dist/` folder.
3. Locate the compiled portable package: **`SIGMA Browser.exe`** (or similar based on target configurations).
4. You can share this `.exe` file with any Windows user. They can run it directly by double-clicking it—no Node.js installation or source files are required.

---

## 📖 User Guide: How to Use SIGMA Browser

Here is how to get the most out of your private browser:

### 1. Navigating the Web
* Launch the browser (either via `npm start` or by double-clicking `SIGMA Browser.exe`).
* Type any URL or search term in the address bar or the homepage search input and press **Enter**.
* Click the **Shield Icon** next to the address bar to view blocked ads/trackers or toggle shield protections for the current website.

### 2. Downloading Videos and HLS Streams
* Navigate to any website containing media streams (e.g. streaming players, video hosters).
* As you play the video, the browser will automatically detect video streams and segment playlists.
* The **Floating Red Download Button** will appear in the bottom-right corner, and the toolbar media icon will light up showing the count of detected resources.
* Click the red button to slide open the **Media Sheet**.
* **Select Quality Options**: If the website uses an HLS master playlist, click the quality dropdown to see the list of qualities (e.g., `1080P — 877 MB`, `720P — 284 MB`).
* Check the checkboxes next to the quality you wish to download.
* Click **Download Selected**.

### 3. Tracking Download Progress
* The **Downloads Panel** will slide open on the right side of the screen.
* Under the **Progress** tab, you will see your stream downloading in real-time with a live progress bar, downloaded size updates, and active speed metrics.
* Once the progress reaches 100%, the browser automatically muxes the segments into a single, fully playable `.mp4` file and moves it to the **Finished** tab.
* Click **Open File** to play the downloaded video instantly in your default media player.

### 4. Customizing Homepage & History
* Hover over any card in the **Recently Visited** section of the homepage and click the **✕** button to delete it from your history and clear it from the feed.
* Access settings from the toolbar menu to customize startup pages, default search engines, ad-blocking settings, and download paths.

---

## 👨‍💻 Developer / Admin Info
* **Name**: Anish Kumar Biswas
* **Email**: [anishkumarbiswas2003@gmail.com](mailto:anishkumarbiswas2003@gmail.com)
* **LinkedIn**: [Anish Biswas Profile](https://www.linkedin.com/in/anish-biswas-892878332?utm_source=share_via&utm_content=profile&utm_medium=member_android)

