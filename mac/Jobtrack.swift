import Cocoa
import WebKit

/// Lies over the page where the title bar is. Without it the page would take the presses that move the window.
final class TitleBar: NSView {
  override func mouseDown(with event: NSEvent) {
    guard event.clickCount == 2 else { window?.performDrag(with: event); return }
    switch UserDefaults.standard.string(forKey: "AppleActionOnDoubleClick") {
    case "None": break
    case "Minimize": window?.performMiniaturize(nil)
    default: window?.performZoom(nil)
    }
  }
}

/// Jobtrack in a window of its own. Starts the local server if it isn't running, and stops it again on quitting.
final class App: NSObject, NSApplicationDelegate, WKNavigationDelegate, WKUIDelegate, WKDownloadDelegate, WKScriptMessageHandler, NSWindowDelegate {
  private static let port = ProcessInfo.processInfo.environment["JOBTRACK_PORT"] ?? "4317"
  private let home = URL(string: "http://127.0.0.1:\(port)/")!
  private let folder = Bundle.main.object(forInfoDictionaryKey: "JobtrackFolder") as! String

  private var window: NSWindow!
  private var web: WKWebView!
  private let titleBar = TitleBar()
  private var server: Process?
  /// Held open while the app runs. The server stops when it closes, so a crash can't leave one behind.
  private var lifeline: Pipe?
  private var output = ""
  private var opening = false
  private var loadedOn = Date.distantPast
  private var savedTo: [ObjectIdentifier: URL] = [:]

  func applicationDidFinishLaunching(_: Notification) {
    let setup = WKWebViewConfiguration()
    setup.userContentController.add(self, name: "look")
    web = WKWebView(frame: .zero, configuration: setup)
    web.navigationDelegate = self
    web.uiDelegate = self
    web.allowsBackForwardNavigationGestures = true

    window = NSWindow(contentRect: NSRect(x: 0, y: 0, width: 1320, height: 880),
                      styleMask: [.titled, .closable, .miniaturizable, .resizable, .fullSizeContentView], backing: .buffered, defer: false)
    window.title = "Jobtrack"
    window.titleVisibility = .hidden
    window.titlebarAppearsTransparent = true
    window.minSize = NSSize(width: 480, height: 480)
    window.isReleasedWhenClosed = false
    window.delegate = self
    window.contentView = web
    web.addSubview(titleBar)
    prepare(zoom: 1)
    window.center()
    window.setFrameAutosaveName("Jobtrack")
    NSApp.mainMenu = menu()
    window.makeKeyAndOrderFront(nil)
    NSApp.activate()
    open()
  }

  func applicationShouldTerminateAfterLastWindowClosed(_: NSApplication) -> Bool { true }

  func applicationWillTerminate(_: Notification) {
    guard let server, server.isRunning else { return }
    kill(-server.processIdentifier, SIGTERM) // The script has a process group of its own, so this reaches the server too.
  }

  /// Home shows today's list, so one left open overnight is loaded again. Other pages may hold unsaved typing.
  func applicationDidBecomeActive(_: Notification) {
    if web?.url == home, !opening, !Calendar.current.isDateInToday(loadedOn) { web.reload() }
  }

  // MARK: The look

  /// Runs before each page shows: leaves room for the title bar, which the page runs up behind, and reports whether the page is light or dark.
  private func prepare(zoom: Double) {
    let height = window.frame.height - window.contentLayoutRect.height // Nothing in full screen.
    titleBar.frame = NSRect(x: 0, y: web.isFlipped ? 0 : web.bounds.height - height, width: web.bounds.width, height: height)
    titleBar.autoresizingMask = [.width, web.isFlipped ? .maxYMargin : .minYMargin]
    let room = "document.documentElement.style.setProperty('--strip', '\(height / zoom)px');"
    let scripts = web.configuration.userContentController
    scripts.removeAllUserScripts()
    scripts.addUserScript(WKUserScript(source: room + """
      new MutationObserver(() => webkit.messageHandlers.look.postMessage(document.documentElement.dataset.look))
        .observe(document.documentElement, { attributeFilter: ['data-look'] });
      """, injectionTime: .atDocumentStart, forMainFrameOnly: true))
    web.pageZoom = zoom
    web.evaluateJavaScript(room)
  }

  /// Remembered so the app's own messages match the page they come before.
  func userContentController(_: WKUserContentController, didReceive message: WKScriptMessage) {
    if let look = message.body as? String { UserDefaults.standard.set(look, forKey: "look") }
  }

  func windowDidEnterFullScreen(_: Notification) { prepare(zoom: web.pageZoom) }
  func windowDidExitFullScreen(_: Notification) { prepare(zoom: web.pageZoom) }

  // MARK: The server

  /// Shows Jobtrack, starting the server first if nothing answers.
  private func open() {
    guard !opening else { return }
    opening = true
    say("Opening Jobtrack")
    ask { answered in
      if answered { self.showHome() } else { self.start(); self.wait() }
    }
  }

  private func showHome() {
    opening = false
    web.load(URLRequest(url: home))
  }

  private func ask(_ then: @escaping (Bool) -> Void) {
    var request = URLRequest(url: home, cachePolicy: .reloadIgnoringLocalCacheData, timeoutInterval: 5)
    request.httpMethod = "HEAD"
    URLSession.shared.dataTask(with: request) { _, response, _ in
      DispatchQueue.main.async { then(response != nil) }
    }.resume()
  }

  private func wait() {
    guard opening else { return }
    ask { answered in
      if answered, self.opening { self.showHome() } else { DispatchQueue.main.asyncAfter(deadline: .now() + 0.3) { self.wait() } }
    }
  }

  private func start() {
    guard server?.isRunning != true else { return }
    output = ""
    let script = Process(), said = Pipe(), held = Pipe()
    script.executableURL = URL(fileURLWithPath: "/bin/zsh")
    script.arguments = ["-l", Bundle.main.path(forResource: "Jobtrack", ofType: "command")!]
    script.environment = ProcessInfo.processInfo.environment.merging(["JOBTRACK_APP": folder]) { $1 }
    script.standardInput = held
    script.standardOutput = said
    script.standardError = said
    said.fileHandleForReading.readabilityHandler = { handle in
      let data = handle.availableData
      if data.isEmpty { handle.readabilityHandler = nil }
      DispatchQueue.main.async { self.heard(String(decoding: data, as: UTF8.self)) }
    }
    script.terminationHandler = { _ in DispatchQueue.main.asyncAfter(deadline: .now() + 0.2) { self.stopped() } } // Its last words may still be arriving.
    lifeline = held
    server = script
    do { try script.run() } catch { fail("Jobtrack couldn’t start", error.localizedDescription) }
  }

  private func heard(_ text: String) {
    output = String((output + text).suffix(4000))
    if opening, text.contains("Getting Jobtrack ready") {
      say("Getting Jobtrack ready", "It has changed since you last opened it, so this takes about a minute.")
    }
  }

  private func stopped() {
    fail(opening ? "Jobtrack couldn’t start" : "Jobtrack stopped", output)
  }

  // MARK: The app's own messages

  private func fail(_ title: String, _ detail: String) {
    opening = false
    say(title, "Try again. If it keeps happening, the details below say why.", detail: detail)
  }

  private func say(_ title: String, _ text: String = "", detail: String? = nil) {
    let safe = { (s: String) in s.replacingOccurrences(of: "&", with: "&amp;").replacingOccurrences(of: "<", with: "&lt;") }
    let plain = detail?.replacingOccurrences(of: "\u{1b}\\[[0-9;]*m", with: "", options: .regularExpression)
    let more = plain.map { "<p><a href='jobtrack:open'>Try again</a></p><pre>\(safe($0))</pre>" } ?? ""
    let macIsDark = NSApp.effectiveAppearance.bestMatch(from: [.aqua, .darkAqua]) == .darkAqua
    let look = UserDefaults.standard.string(forKey: "look") ?? (macIsDark ? "dark" : "light")
    web.loadHTMLString("""
      <!DOCTYPE html><html class="\(look == "dark" ? "dark" : "light")"><meta charset="utf-8"><title>Jobtrack</title><style>
      html { --base: #d3e2ed; --ink: #10243a; --soft: #34495d; --main: #0a5a8c; --onmain: #fff; background: var(--base); }
      .dark { --base: #0b1a2b; --ink: #f3f8fc; --soft: #c6d5e2; --main: #8fd3ea; --onmain: #0b2136; }
      body { margin: 0; min-height: 100vh; box-sizing: border-box; padding: 32px; display: grid; place-content: center; justify-items: center; gap: 12px; color: var(--ink); font: 17px/1.5 -apple-system, sans-serif; text-align: center; }
      h1 { margin: 0; font-size: 28px; } p { margin: 0; color: var(--soft); }
      a { display: inline-block; margin: 8px; padding: 10px 24px; border-radius: 22px; background: var(--main); color: var(--onmain); font-weight: 600; text-decoration: none; }
      pre { max-width: 80vw; max-height: 40vh; overflow: auto; white-space: pre-wrap; text-align: left; font-size: 13px; color: var(--soft); }
      </style><h1>\(safe(title))</h1><p>\(safe(text))</p>\(more)
      """, baseURL: nil)
  }

  // MARK: Links and downloads

  private func isOurs(_ url: URL) -> Bool { url.scheme == home.scheme && url.host == home.host && url.port == home.port }

  private func openOutside(_ url: URL) {
    if ["http", "https", "mailto"].contains(url.scheme) { NSWorkspace.shared.open(url) }
  }

  func webView(_: WKWebView, decidePolicyFor action: WKNavigationAction, decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
    guard let url = action.request.url else { return decisionHandler(.cancel) }
    if url.scheme == "jobtrack" {
      decisionHandler(.cancel)
      return open()
    }
    if isOurs(url) || url.scheme == "about" { return decisionHandler(action.shouldPerformDownload ? .download : .allow) }
    decisionHandler(.cancel)
    if action.navigationType == .linkActivated { openOutside(url) }
  }

  /// Links meant for a new tab, such as a job's posting, open in the usual browser.
  func webView(_: WKWebView, createWebViewWith _: WKWebViewConfiguration, for action: WKNavigationAction, windowFeatures _: WKWindowFeatures) -> WKWebView? {
    if let url = action.request.url { openOutside(url) }
    return nil
  }

  func webView(_: WKWebView, decidePolicyFor response: WKNavigationResponse, decisionHandler: @escaping (WKNavigationResponsePolicy) -> Void) {
    let kind = (response.response as? HTTPURLResponse)?.value(forHTTPHeaderField: "Content-Disposition") ?? ""
    decisionHandler(kind.hasPrefix("attachment") || !response.canShowMIMEType ? .download : .allow)
  }

  func webView(_: WKWebView, didFinish _: WKNavigation!) {
    if web.url.map(isOurs) == true { loadedOn = Date() }
  }

  /// The server may have been stopped from elsewhere. Opening again starts it.
  func webView(_: WKWebView, didFailProvisionalNavigation _: WKNavigation!, withError error: Error) {
    if (error as NSError).code == NSURLErrorCannotConnectToHost { open() }
  }

  func webViewWebContentProcessDidTerminate(_: WKWebView) { open() }

  func webView(_: WKWebView, navigationAction _: WKNavigationAction, didBecome download: WKDownload) { download.delegate = self }
  func webView(_: WKWebView, navigationResponse _: WKNavigationResponse, didBecome download: WKDownload) { download.delegate = self }

  /// Saves to Downloads without ever replacing a file.
  func download(_ download: WKDownload, decideDestinationUsing _: URLResponse, suggestedFilename: String, completionHandler: @escaping (URL?) -> Void) {
    let folder = FileManager.default.urls(for: .downloadsDirectory, in: .userDomainMask)[0]
    let name = URL(fileURLWithPath: suggestedFilename)
    var file = folder.appendingPathComponent(name.lastPathComponent), n = 2
    while FileManager.default.fileExists(atPath: file.path) {
      file = folder.appendingPathComponent("\(name.deletingPathExtension().lastPathComponent) \(n).\(name.pathExtension)")
      n += 1
    }
    savedTo[ObjectIdentifier(download)] = file
    completionHandler(file)
  }

  func downloadDidFinish(_ download: WKDownload) {
    if let file = savedTo.removeValue(forKey: ObjectIdentifier(download)) { NSWorkspace.shared.activateFileViewerSelecting([file]) }
  }

  func download(_ download: WKDownload, didFailWithError error: Error, resumeData _: Data?) {
    savedTo.removeValue(forKey: ObjectIdentifier(download))
    NSAlert(error: error).beginSheetModal(for: window)
  }

  // MARK: Menus

  @objc private func reloadPage() { if web.url.map(isOurs) == true { web.reload() } else { open() } }
  @objc private func actualSize() { prepare(zoom: 1) }
  @objc private func zoomIn() { prepare(zoom: min(web.pageZoom + 0.1, 2)) }
  @objc private func zoomOut() { prepare(zoom: max(web.pageZoom - 0.1, 0.5)) }

  private func menu() -> NSMenu {
    func item(_ title: String, _ action: Selector?, _ key: String = "", _ flags: NSEvent.ModifierFlags = .command, to target: AnyObject? = nil) -> NSMenuItem {
      let i = NSMenuItem(title: title, action: action, keyEquivalent: key)
      i.keyEquivalentModifierMask = flags
      i.target = target
      return i
    }
    func submenu(_ title: String, _ items: [NSMenuItem]) -> NSMenuItem {
      let i = NSMenuItem()
      i.submenu = NSMenu(title: title)
      items.forEach { i.submenu!.addItem($0) }
      return i
    }
    let main = NSMenu()
    main.addItem(submenu("Jobtrack", [
      item("About Jobtrack", #selector(NSApplication.orderFrontStandardAboutPanel(_:))), .separator(),
      item("Hide Jobtrack", #selector(NSApplication.hide(_:)), "h"),
      item("Hide Others", #selector(NSApplication.hideOtherApplications(_:)), "h", [.command, .option]), .separator(),
      item("Quit Jobtrack", #selector(NSApplication.terminate(_:)), "q"),
    ]))
    main.addItem(submenu("Edit", [
      item("Undo", Selector(("undo:")), "z"), item("Redo", Selector(("redo:")), "z", [.command, .shift]), .separator(),
      item("Cut", #selector(NSText.cut(_:)), "x"), item("Copy", #selector(NSText.copy(_:)), "c"),
      item("Paste", #selector(NSText.paste(_:)), "v"), item("Select All", #selector(NSText.selectAll(_:)), "a"),
    ]))
    main.addItem(submenu("View", [
      item("Back", #selector(WKWebView.goBack(_:)), "["), item("Forward", #selector(WKWebView.goForward(_:)), "]"),
      item("Reload", #selector(reloadPage), "r", to: self), .separator(),
      item("Actual Size", #selector(actualSize), "0", to: self), item("Zoom In", #selector(zoomIn), "+", to: self),
      item("Zoom Out", #selector(zoomOut), "-", to: self), .separator(),
      item("Enter Full Screen", #selector(NSWindow.toggleFullScreen(_:)), "f", [.command, .control]),
    ]))
    let windows = submenu("Window", [
      item("Minimise", #selector(NSWindow.performMiniaturize(_:)), "m"), item("Close", #selector(NSWindow.performClose(_:)), "w"),
    ])
    main.addItem(windows)
    NSApp.windowsMenu = windows.submenu
    return main
  }
}

let app = App()
NSApplication.shared.delegate = app
NSApplication.shared.setActivationPolicy(.regular)
NSApplication.shared.run()
