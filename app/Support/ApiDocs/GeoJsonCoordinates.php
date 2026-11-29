<?php

namespace App\Support\ApiDocs;

use Dedoc\Scramble\Support\Generator\Combined\AnyOf;
use Dedoc\Scramble\Support\Generator\MediaType;
use Dedoc\Scramble\Support\Generator\Operation;
use Dedoc\Scramble\Support\Generator\RequestBodyObject;
use Dedoc\Scramble\Support\Generator\Schema;
use Dedoc\Scramble\Support\Generator\Types\ArrayType;
use Dedoc\Scramble\Support\Generator\Types\NumberType;
use Dedoc\Scramble\Support\Generator\Types\ObjectType;
use Dedoc\Scramble\Support\Generator\Types\Type;
use Dedoc\Scramble\Support\RouteInfo;

/**
 * Documents GeoJSON `coordinates` in request bodies as positions.
 *
 * The validation rules only say `coordinates` is an array, so Scramble
 * documents it as a list of strings. A GeoJSON geometry (an object whose
 * `type` is Point, LineString or MultiLineString) takes positions, each
 * `[longitude, latitude]`: one for a Point, a list for a LineString, and a
 * list of lists for a MultiLineString (RFC 7946, section 3.1).
 */
final class GeoJsonCoordinates
{
    private const GEOMETRY_TYPES = ['Point', 'LineString', 'MultiLineString'];

    public function __invoke(Operation $operation, RouteInfo $routeInfo): void
    {
        $body = $operation->requestBodyObject;

        if (! $body instanceof RequestBodyObject) {
            return;
        }

        foreach ($body->content as $content) {
            $schema = $content instanceof MediaType ? $content->schema : $content;

            if ($schema instanceof Schema) {
                $this->walk($schema->type);
            }
        }
    }

    private function walk(Type $type): void
    {
        if ($type instanceof ArrayType && $type->items instanceof Type) {
            $this->walk($type->items);

            return;
        }

        if (! $type instanceof ObjectType) {
            return;
        }

        if ($this->isGeometry($type)) {
            $type->properties['coordinates'] = self::positions();
        }

        foreach ($type->properties as $property) {
            if ($property instanceof Type) {
                $this->walk($property);
            }
        }
    }

    private function isGeometry(ObjectType $type): bool
    {
        $geometryType = $type->properties['type'] ?? null;

        return isset($type->properties['coordinates'])
            && $geometryType instanceof Type
            && array_intersect(self::GEOMETRY_TYPES, $geometryType->enum) !== [];
    }

    private static function positions(): Type
    {
        $position = (new ArrayType)->setItems(new NumberType)->setMin(2)->setMax(2);
        $line = (new ArrayType)->setItems($position);

        return (new AnyOf)
            ->setItems([$position, $line, (new ArrayType)->setItems($line)])
            ->setDescription('GeoJSON positions, each `[longitude, latitude]`: one for a `Point`, a list for a `LineString`, a list of lists for a `MultiLineString`.');
    }
}
