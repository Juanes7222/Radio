set -eu

station_url=http://127.0.0.1/api/station/azuratest_radio
status=$(curl -sS -o /dev/null -w '%{http_code}' "$station_url")
if [ "$status" = 200 ]; then
    exit 0
fi
if [ "$status" != 404 ]; then
    echo "Unexpected AzuraCast fixture status: $status" >&2
    exit 1
fi

mkdir -p "$INIT_MUSIC_PATH"
ffmpeg -nostdin -hide_banner -loglevel error -y \
    -f lavfi -i sine=frequency=440 -f lavfi -i color=c=navy:s=64x64 \
    -t 70 -map 0:a -map 1:v -c:a libmp3lame -c:v mjpeg -disposition:v attached_pic \
    -metadata title=Radio-Staging -metadata artist=Fixture "$INIT_MUSIC_PATH/fixture.mp3"
azuracast_install --load-fixtures --no-interaction

curl -fsS -X PUT -H "Authorization: Bearer $INIT_ADMIN_API_KEY" -H 'Content-Type: application/json' \
    --data '{"request_threshold":0,"request_delay":0}' http://127.0.0.1/api/admin/station/1 >/dev/null
azuracast_cli azuracast:radio:restart --no-interaction
azuracast_cli azuracast:sync:nowplaying:station azuratest_radio --quiet
