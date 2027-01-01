# Receipt Booth

An offline browser kiosk for a Mac, webcam and 80 mm thermal receipt printer. Guests take four timed poses, preview their photos in thirteen frames, and print a receipt or download a PNG.

## Hosted on Vercel

Open [Receipt Booth on Vercel](https://photobooth-setup.vercel.app/). The hosted booth uses HTTPS for camera access, processes photos on the device, and offers PNG download and **Print…**. Demo mode works without a camera.

To deploy, import this repository in Vercel with the repository root as the project directory. The checked-in configuration uses **Other**, skips the build, and publishes `public/`. The local Node.js service stays on the Mac with the thermal printer.

## Run locally

Install Node.js 20 or newer, then run:

```sh
node server.mjs
```

Open [http://127.0.0.1:8765](http://127.0.0.1:8765) in Chrome and allow camera access when you start. To try the entire flow without hardware, open **Operator settings**, enable **Demo mode**, and save. The kiosk uses original generated sample portraits in this mode. **Start** uses the default frame. **Browse frames** lets guests compare samples before capture, and **Change frame** opens the gallery with their four captured photos. In Operator settings, enable or reorder the guest frames, choose the default and add an optional receipt footer. **Calibration strip** opens a test page for checking the printable width and contrast.

## Event presets

In **Operator settings**, set **Event preset** to **CallBridge** for the CallBridge theme, event copy and three matching frames: Conversation Strip, Across the Bridge, and Signal & Studio. Each preset keeps its own event name, date, welcome message, footer and frame choices, so switching back restores the previous setup. Camera, timing, flash and print settings are shared. Leave **Event date** empty to use the current date.

Digital receipts use violet accents. Thermal prints use the same layout in pure black and white. The logo in `public/callbridge-logo.png` is the one published on [callbridge.sg](https://callbridge.sg).

## Working without sound or flash

The booth plays no audio. Guests see a countdown, a photo number and a **Captured** message for each shot. They can tick **No screen flash** for their session, or the operator can turn off **Capture flash** for everyone. The flash also stays off when the device asks for reduced motion.

## Connect the printer on macOS

1. Add the printer using its macOS driver in **System Settings → Printers & Scanners**.
2. Run `lpstat -p` to find its queue name. Use `lpoptions -p YOUR_QUEUE -l` to identify the driver's roll media options.
3. Start the booth with the queue name. If the driver requires an explicit media size, use `BOOTH_MEDIA` for the 80 × 150 mm layouts and `BOOTH_SHORT_MEDIA` for 80 × 78 mm grid layouts.

   ```sh
   BOOTH_PRINTER=YOUR_QUEUE node server.mjs
   ```

4. Run a calibration strip. The default raster is 576 dots wide at 8 dots/mm. Set `BOOTH_PRINT_DOTS` to the printer's actual printable width if needed. The paper remains 80 mm wide. Check alignment, print a solo portrait and a group shot, then adjust contrast and verify feed and cut position. Enable cutting in the printer driver if available.

With no queue configured, **Print…** opens browser printing. Select the thermal printer, the matching 80 × 150 mm or 80 × 78 mm paper size if supported, and actual size. Disable browser headers and footers. **Queued** means the operating system accepted the job. Check the printer before resubmitting a stalled job.

## Session handling

The app keeps guest images in memory and clears them on Done, Retake or after three idle minutes on the review screen. A countdown with a **Keep my photos** button appears for the last minute. Downloads and print jobs are handled by the operating system. The print service listens only on `127.0.0.1`. Phone QR pickup is a future milestone.
