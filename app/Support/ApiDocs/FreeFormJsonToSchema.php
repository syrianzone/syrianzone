<?php

namespace App\Support\ApiDocs;

use Dedoc\Scramble\Extensions\TypeToSchemaExtension;
use Dedoc\Scramble\Support\Generator\Types\MixedType;
use Dedoc\Scramble\Support\Generator\Types\ObjectType;
use Dedoc\Scramble\Support\Type\ObjectType as InferredObjectType;
use Dedoc\Scramble\Support\Type\Type;

/**
 * Documents FreeFormJson as an open JSON object: any keys, any JSON values,
 * marked `x-free-form: true` so readers and the ratchet can tell a value that
 * is open on purpose from one nobody typed.
 */
final class FreeFormJsonToSchema extends TypeToSchemaExtension
{
    public function shouldHandle(Type $type): bool
    {
        // A docblock name keeps its leading backslash. Pint shortens it to the
        // imported name in a file it formats, and a documented shape is read
        // without resolving imports, so the short name counts too.
        return $type instanceof InferredObjectType
            && in_array(ltrim($type->name, '\\'), [FreeFormJson::class, class_basename(FreeFormJson::class)], true);
    }

    public function toSchema(Type $type): ObjectType
    {
        $schema = (new ObjectType)->setDescription('Free-form JSON object: its keys are chosen by its author and are not part of this contract.');
        // Any value under any key, so generated clients read it as a map of
        // unknowns rather than an empty object.
        $schema->additionalProperties(new MixedType);
        $schema->setExtensionProperty('free-form', true);

        return $schema;
    }
}
