# Liquidsoap 2.4/2.5 on AzuraCast, custom_pre_fade.
locutor_station_dir = path.concat(path.dirname(settings.azuracast.temp_path()), "locutor")
locutor_legacy_dir = "/var/azuracast/stations/1/locutor"
locutor_dir = if file.is_directory(locutor_station_dir) or not file.is_directory(locutor_legacy_dir) then
  locutor_station_dir
else
  locutor_legacy_dir
end
locutor_queue = request.queue(id="locutor", interactive=false, prefetch=1)
locutor_music = radio
locutor_track = ref({token="", playlist=""})
locutor_empty = {id="", track="", start=0., stop=0., rid=(-1)}
locutor_pending = ref(locutor_empty)
locutor_used = ref("")

def locutor_on_music(m) =
  if m["locutor_id"] == "" then
    locutor_track := {token=string(int_of_float(time() * 1000.)), playlist=m["playlist_id"]}
  else
    locutor_track := {token="", playlist=""}
  end
end

def locutor_live() =
  azuracast.live_enabled() or azuracast.to_live()
end

def locutor_write(name, data) =
  # Heartbeats and acknowledgements run independently and need separate temp files.
  tmp = "#{locutor_dir}/#{name}.tmp"
  file.write(data=data, tmp)
  file.move(atomic=true, tmp, "#{locutor_dir}/#{name}.json")
end

def locutor_poll() =
  try
    t = locutor_track()
    remaining = locutor_music.remaining()
    # Unknown lengths can be infinite. Always publish a valid heartbeat.
    remaining = if remaining >= 0. and remaining <= 86400. then remaining else -1. end
    state = {track=t.token, playlist=t.playlist, now=time(),
      remaining=remaining, live=locutor_live(),
      buffer=settings.azuracast.default_cross()}
    locutor_write("state", json.stringify(state))
    manifest = "#{locutor_dir}/offer.json"
    if file.exists(manifest) then
      let json.parse (offer : {id:string,track:string,start:float,stop:float}) =
        file.contents(manifest)
      if offer.track == t.token and t.playlist != "" and offer.stop > time() and
          offer.stop > offer.start and offer.stop - offer.start <= 60. and offer.id != locutor_used() and
          not locutor_live() and string.match(pattern="^[a-f0-9]{32}$", offer.id) then
        if offer.id != locutor_pending().id then
          locutor_pending := locutor_empty
          locutor_queue.set_queue([])
          r = request.create("annotate:liq_disable_autocue=\"true\",locutor_id=\"#{offer.id}\",title=\"Hora de la emisora\":#{locutor_dir}/#{offer.id}.mp3")
          locutor_queue.push(r)
          locutor_pending := {id=offer.id,track=offer.track,start=offer.start,stop=offer.stop,rid=request.id(r)}
        end
      else
        locutor_pending := locutor_empty
      end
    else
      locutor_pending := locutor_empty
    end
  catch err do
    locutor_pending := locutor_empty
    log("Locutor unavailable: #{err}")
  end
  1.
end
thread.run.recurrent(fast=false, locutor_poll)

def locutor_eligible() =
  p = locutor_pending()
  now = time()
  if p.id == "" or p.id == locutor_used() or p.track != locutor_track().token or
      locutor_live() or now < p.start or now >= p.stop then
    false
  else
    q = locutor_queue.queue()
    if list.length(q) == 1 then request.id(list.hd(q)) == p.rid else false end
  end
end
locutor_queue.on_track(synchronous=true, fun (m) -> locutor_used := m["locutor_id"])
%ifdef source.composition.file
radio = switch(id="station_clock",
  [(locutor_eligible, locutor_queue.{track_sensitive=true, single=true}),
   ({true}, locutor_music.{track_sensitive=true})])
%else
radio = switch(id="station_clock", track_sensitive=true, single=[true,false],
  [(locutor_eligible, locutor_queue), ({true}, locutor_music)])
%endif
# The child may already have decoded the next track when switch evaluates.
radio.on_track(synchronous=true, locutor_on_music)

# Leave normal music transitions intact. Never crossfade a notice.
def locutor_transition(old, new) =
  if old.metadata["locutor_id"] != "" or new.metadata["locutor_id"] != "" then
    sequence([old.source, new.source])
  else
    azuracast.live_aware_crossfade_impl(old, new)
  end
end

def locutor_confirm(m) =
  notice_id = m["locutor_id"]
  if notice_id != "" and not locutor_live() then
    try
      locutor_write("played", json.stringify({id=notice_id, now=time()}))
    catch err do
      log("Locutor confirmation failed: #{err}")
    end
  end
end

def replaces azuracast.apply_crossfade(s) =
  result = cross(duration=settings.azuracast.default_cross(), locutor_transition, s)
  result.on_metadata(synchronous=false, locutor_confirm)
  result
end
