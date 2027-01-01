<?php

declare(strict_types=1);

use App\AppFactory;
use App\Doctrine\ReloadableEntityManagerInterface;
use App\Entity\Repository\StationRepository;
use App\Entity\Station;
use App\Entity\StationBackendConfiguration;
use App\Event\Radio\WriteLiquidsoapConfiguration;
use App\Radio\Backend\Liquidsoap;
use App\Radio\Configuration;
use Psr\EventDispatcher\EventDispatcherInterface;
use Symfony\Component\Process\Process;

require '/var/azuracast/www/vendor/autoload.php';
umask(0077);

function stableConfig(string $config): string
{
    $withoutMarkers = preg_replace('/^# (BEGIN|END) Radio clock\r?\n/m', '', $config);
    return preg_replace('/\{str_[a-z0-9]+\||\|str_[a-z0-9]+\}/', 'RAW_DELIMITER', $withoutMarkers);
}

function renderConfig(Station $station, EventDispatcherInterface $events): string
{
    $event = new WriteLiquidsoapConfiguration($station, false, false);
    $events->dispatch($event);
    return $event->buildConfiguration();
}

function withClock(?string $existing, string $source): string
{
    $base = trim(str_replace("\r\n", "\n", $existing ?? ''));
    $start = '# BEGIN Radio clock';
    $end = '# END Radio clock';
    $block = "$start\n$source\n$end";
    $startIndex = strpos($base, $start);
    $endIndex = strpos($base, $end);

    if ($startIndex !== false || $endIndex !== false) {
        if (substr_count($base, $start) !== 1 || substr_count($base, $end) !== 1 ||
            $startIndex === false || $endIndex === false || $endIndex < $startIndex) {
            throw new RuntimeException('El bloque administrado del locutor está incompleto o duplicado.');
        }
        $endIndex += strlen($end);
        return substr_replace($base, $block, $startIndex, $endIndex - $startIndex);
    }

    if (str_contains($base, 'locutor_queue')) {
        if (substr_count($base, $source) !== 1 || substr_count($base, 'locutor_queue') !== substr_count($source, 'locutor_queue')) {
            throw new RuntimeException('Ya existe un locutor personalizado en Pre-Fade. Conserva una copia y migra ese bloque antes de continuar.');
        }
        return str_replace($source, $block, $base);
    }
    return $base === '' ? $block : "$base\n\n$block";
}

try {
    [, $mode, $selector, $dir] = $argv;
    $services = AppFactory::createApp()->getContainer();
    $station = $services->get(StationRepository::class)->findByIdentifier($selector);
    if (!$station instanceof Station || $station->backend_type->value !== 'liquidsoap') {
        throw new RuntimeException('La estación indicada no existe o no usa Liquidsoap.');
    }

    $em = $services->get(ReloadableEntityManagerInterface::class);
    $events = $services->get(EventDispatcherInterface::class);
    $liquidsoap = $services->get(Liquidsoap::class);
    $field = StationBackendConfiguration::CUSTOM_PRE_FADE;
    $settings = $station->backend_config;
    $original = $settings->getCustomConfigurationSection($field);
    $previousRestart = $station->needs_restart;
    $configPath = $station->getRadioConfigDir() . '/liquidsoap.liq';
    $runningFile = is_file($configPath) ? file_get_contents($configPath) : '';
    $rendered = stableConfig(renderConfig($station, $events));
    $snapshotPath = "$dir/plan.json";

    if ($mode === 'plan') {
        $source = trim(str_replace("\r\n", "\n", (string)file_get_contents("$dir/locutor.liq")));
        if ($source === '') {
            throw new RuntimeException('No se pudo leer locutor.liq.');
        }
        $desired = withClock($original, $source);
        $settings->setCustomConfigurationSection($field, $desired);
        $station->backend_config = $settings;
        $candidate = renderConfig($station, $events);
        $validator = new Process(['liquidsoap', '--check', '-'], input: $candidate, timeout: 45);
        $validator->run();
        if (!$validator->isSuccessful()) {
            file_put_contents("$dir/validation.log", $validator->getOutput() . $validator->getErrorOutput());
            throw new RuntimeException('Liquidsoap rechazó la configuración generada. Consulta validation.log en el respaldo local.');
        }

        $music = [];
        foreach ($station->playlists as $playlist) {
            if ($playlist->is_enabled && $playlist->type->value === 'default' && $playlist->schedule_items->isEmpty()) {
                $music[] = $playlist->name;
            }
        }
        preg_match('/^settings\.azuracast\.default_cross := ([0-9.]+)/m', $candidate, $crossfade);
        $group = Configuration::getSupervisorGroupName($station);
        $id = $station->id;
        $plan = [
            'id' => $id,
            'bridge' => dirname($station->getRadioTempDir()) . '/locutor',
            'config' => $configPath,
            'program' => $group . ':' . $liquidsoap->getSupervisorProgramName($station),
            'port' => $station->enable_streamers ? $liquidsoap->getStreamPort($station) : 0,
            'music' => $music,
            'crossfade' => (float)($crossfade[1] ?? 0),
            'sameFile' => stableConfig($runningFile) === stableConfig($candidate),
            'sameSection' => $original === $desired,
            'hasConfig' => $runningFile !== '',
            'configHash' => hash('sha256', $runningFile),
        ];
        $snapshot = $plan + [
            'before' => $original,
            'beforeRestart' => $previousRestart,
            'beforeHash' => hash('sha256', $rendered),
            'after' => $desired,
            'afterHash' => hash('sha256', stableConfig($candidate)),
        ];
        file_put_contents($snapshotPath, json_encode($snapshot, JSON_THROW_ON_ERROR));
        file_put_contents("$dir/candidate.liq", $candidate);
        if ($runningFile !== '') {
            file_put_contents("$dir/previous.liq", $runningFile);
        }
        echo json_encode($plan, JSON_THROW_ON_ERROR);
        exit;
    }

    $snapshot = json_decode(file_get_contents($snapshotPath), true, flags: JSON_THROW_ON_ERROR);
    $hash = hash('sha256', $rendered);
    if ($mode === 'save' && $original === $snapshot['before'] && $hash === $snapshot['beforeHash']) {
        if ($original !== $snapshot['after']) {
            $settings->setCustomConfigurationSection($field, $snapshot['after']);
            $station->backend_config = $settings;
            $em->flush();
        }
    } elseif ($mode === 'verify' && $original === $snapshot['after'] && $hash === $snapshot['afterHash']) {
        exit;
    } elseif ($mode === 'restore' && $original === $snapshot['after'] && $hash === $snapshot['afterHash']) {
        $settings->setCustomConfigurationSection($field, $snapshot['before']);
        $station->backend_config = $settings;
        $station->needs_restart = $snapshot['beforeRestart'];
        $em->flush();
    } elseif ($mode === 'confirm' && $original === $snapshot['after'] && $hash === $snapshot['afterHash'] &&
        $rendered === stableConfig($runningFile)) {
        $station->needs_restart = false;
        $em->flush();
    } else {
        throw new RuntimeException('La configuración de la estación cambió durante la instalación. Vuelve a generar el plan.');
    }
} catch (Throwable $error) {
    fwrite(STDERR, $error->getMessage() . PHP_EOL);
    exit(1);
}
