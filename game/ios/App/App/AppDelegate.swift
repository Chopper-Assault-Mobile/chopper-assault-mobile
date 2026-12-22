import UIKit
import Capacitor

/// The game's screen. Swipes from the screen edges are held back (the first swipe only
/// shows the Home bar, a second one leaves), so a thumb on the on-screen sticks does not
/// close the game by accident. Hiding the status bar is done by the "SystemBars" setting
/// in capacitor.config.ts. SceneDelegate.swift puts this class on the screen (and
/// Main.storyboard names it too) instead of Capacitor's own.
class GameViewController: CAPBridgeViewController {
    override var preferredScreenEdgesDeferringSystemGestures: UIRectEdge { .all }

    override func capacitorDidLoad() {
        bridge?.registerPluginInstance(GunKick())
    }
}

/// The tap felt for each shot (gunKick in haptics.ts). Capacitor's own Haptics plugin only has three
/// fixed strengths, all too strong for a gun that fires many times a second; iOS takes any strength.
@objc(GunKick)
class GunKick: CAPPlugin, CAPBridgedPlugin {
    let identifier = "GunKick"
    let jsName = "GunKick"
    let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "play", returnType: CAPPluginReturnPromise)
    ]
    private var makers: [String: UIImpactFeedbackGenerator] = [:]
    private let styles: [String: UIImpactFeedbackGenerator.FeedbackStyle] = [
        "soft": .soft, "light": .light, "medium": .medium, "heavy": .heavy, "rigid": .rigid
    ]

    @objc func play(_ call: CAPPluginCall) {
        let feel = call.getString("feel") ?? "light"
        let strength = min(1, max(0, call.getDouble("strength") ?? 0.5))
        DispatchQueue.main.async {
            let maker = self.makers[feel] ?? UIImpactFeedbackGenerator(style: self.styles[feel] ?? .light)
            self.makers[feel] = maker
            maker.impactOccurred(intensity: CGFloat(strength))
            maker.prepare()
            call.resolve()
        }
    }
}

@UIApplicationMain
class AppDelegate: UIResponder, UIApplicationDelegate {

    var window: UIWindow?

    func application(_ application: UIApplication, didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]?) -> Bool {
        // Keep the screen awake while the game is open (see SceneDelegate.swift).
        application.isIdleTimerDisabled = true
        return true
    }

    func applicationWillResignActive(_ application: UIApplication) {
        // Sent when the application is about to move from active to inactive state. This can occur for certain types of temporary interruptions (such as an incoming phone call or SMS message) or when the user quits the application and it begins the transition to the background state.
        // Use this method to pause ongoing tasks, disable timers, and invalidate graphics rendering callbacks. Games should use this method to pause the game.
    }

    func applicationDidEnterBackground(_ application: UIApplication) {
        // Use this method to release shared resources, save user data, invalidate timers, and store enough application state information to restore your application to its current state in case it is terminated later.
        // If your application supports background execution, this method is called instead of applicationWillTerminate: when the user quits.
    }

    func applicationWillEnterForeground(_ application: UIApplication) {
        // Called as part of the transition from the background to the active state; here you can undo many of the changes made on entering the background.
    }

    func applicationDidBecomeActive(_ application: UIApplication) {
        // Restart any tasks that were paused (or not yet started) while the application was inactive. If the application was previously in the background, optionally refresh the user interface.
    }

    func applicationWillTerminate(_ application: UIApplication) {
        // Called when the application is about to terminate. Save data if appropriate. See also applicationDidEnterBackground:.
    }

    func application(_ application: UIApplication,
                     configurationForConnecting connectingSceneSession: UISceneSession,
                     options: UIScene.ConnectionOptions) -> UISceneConfiguration {
        let config = UISceneConfiguration(name: "Default Configuration",
                                          sessionRole: connectingSceneSession.role)
        config.delegateClass = SceneDelegate.self
        return config
    }
}
