package expo.modules.playupdates

import com.google.android.play.core.appupdate.AppUpdateManagerFactory
import com.google.android.play.core.install.model.UpdateAvailability
import expo.modules.kotlin.Promise
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

class PlayUpdatesModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("PlayUpdates")

    AsyncFunction("availableVersionCode") { promise: Promise ->
      val context = appContext.reactContext?.applicationContext
      if (context == null) {
        promise.resolve(null)
        return@AsyncFunction
      }

      AppUpdateManagerFactory.create(context).appUpdateInfo.addOnCompleteListener { task ->
        val info = if (task.isSuccessful) task.result else null
        val available = info?.updateAvailability() == UpdateAvailability.UPDATE_AVAILABLE
        promise.resolve(if (available) info?.availableVersionCode() else null)
      }
    }
  }
}
