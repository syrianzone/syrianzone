<?php

namespace App\Support;

use Aws\CommandInterface;
use Aws\Exception\AwsException;
use Closure;
use GuzzleHttp\Promise\Create;
use Psr\Http\Message\RequestInterface;
use RuntimeException;

final readonly class MediaMutationJournal
{
    public function __construct(private string $directory) {}

    public function __invoke(callable $next): Closure
    {
        return function (CommandInterface $command, ?RequestInterface $request = null) use ($next) {
            if (! in_array($command->getName(), ['PutObject', 'CopyObject', 'CompleteMultipartUpload', 'DeleteObject', 'DeleteObjects'], true)) {
                return $next($command, $request);
            }

            $path = $this->record($command);
            // A successful retry could hide an earlier request with an unknown outcome.
            $command['@retries'] = 0;

            return $next($command, $request)->then(
                function ($result) use ($path) {
                    @unlink($path);

                    return $result;
                },
                function ($error) use ($path) {
                    if ($error instanceof AwsException && in_array($error->getStatusCode(), [400, 401, 403, 404, 409, 412, 422], true)) {
                        @unlink($path);
                    }

                    return Create::rejectionFor($error);
                },
            );
        };
    }

    private function record(CommandInterface $command): string
    {
        $intent = json_encode([
            'time' => gmdate(DATE_ATOM),
            'operation' => $command->getName(),
            'bucket' => $command['Bucket'],
            'keys' => $command->getName() === 'DeleteObjects'
                ? array_column($command['Delete']['Objects'], 'Key')
                : [$command['Key']],
        ], JSON_THROW_ON_ERROR);
        $path = $this->directory.'/'.bin2hex(random_bytes(16)).'.json';
        $file = @fopen($path, 'xb');
        if ($file === false) {
            throw new RuntimeException('Cannot open the media mutation journal.');
        }

        try {
            $directory = @fopen($this->directory, 'rb');
            if ($directory === false) {
                throw new RuntimeException('Cannot open the media mutation journal directory.');
            }
            try {
                if (fwrite($file, $intent) !== strlen($intent) || ! fflush($file) || ! fsync($file) || ! fsync($directory)) {
                    throw new RuntimeException('Cannot persist the media mutation journal.');
                }
            } finally {
                fclose($directory);
            }
        } finally {
            fclose($file);
        }

        return $path;
    }
}
