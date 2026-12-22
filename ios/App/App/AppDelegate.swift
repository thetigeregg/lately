import UIKit
import Capacitor
import UserNotifications

class AppDelegate: NSObject, UIApplicationDelegate {
    func application(_ application: UIApplication, didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]?) -> Bool {
        LaunchNotificationTap.shared.startWaiting()
        return true
    }

    func application(
        _ application: UIApplication,
        configurationForConnecting connectingSceneSession: UISceneSession,
        options: UIScene.ConnectionOptions
    ) -> UISceneConfiguration {
        let configuration = UISceneConfiguration(name: nil, sessionRole: connectingSceneSession.role)
        configuration.delegateClass = SceneDelegate.self
        return configuration
    }

    func application(
        _ application: UIApplication,
        supportedInterfaceOrientationsFor window: UIWindow?
    ) -> UIInterfaceOrientationMask {
        ApplicationDelegateProxy.shared.application(application, supportedInterfaceOrientationsFor: window)
    }
}

/// Keeps the notification tap that opened the app until Capacitor can take it.
///
/// iOS delivers that tap while the app is starting and drops it if nothing is
/// registered yet. Capacitor registers only when its web view loads, which under
/// SwiftUI is too late. Once it does, it replaces this and gets later taps itself.
final class LaunchNotificationTap: NSObject, UNUserNotificationCenterDelegate {
    static let shared = LaunchNotificationTap()
    private var response: UNNotificationResponse?

    func startWaiting() {
        UNUserNotificationCenter.current().delegate = self
    }

    func userNotificationCenter(
        _ center: UNUserNotificationCenter,
        didReceive response: UNNotificationResponse,
        withCompletionHandler completionHandler: @escaping () -> Void
    ) {
        self.response = response
        completionHandler()
    }

    /// Call once Capacitor's plugins are loaded.
    func handOver(to router: NotificationRouter) {
        guard let response else { return }
        self.response = nil
        router.userNotificationCenter(.current(), didReceive: response) {}
    }
}
