<?php

namespace App\Resolver;

use App\Attribute\RequestDTO;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\HttpKernel\Controller\ValueResolverInterface;
use Symfony\Component\HttpKernel\ControllerMetadata\ArgumentMetadata;
use Symfony\Component\Validator\Validator\ValidatorInterface;
use Symfony\Component\HttpKernel\Exception\BadRequestHttpException;
use Symfony\Component\Serializer\SerializerInterface;

class RequestDTOResolver implements ValueResolverInterface
{
    public function __construct(
        private ValidatorInterface $validator,
        private SerializerInterface $serializer
    ) {}

    public function resolve(Request $request, ArgumentMetadata $argument): iterable
    {
        $attributes = $argument->getAttributes(RequestDTO::class);

        if (!$attributes) {
            return [];
        }

        $dtoClass = $argument->getType();

        if (!$dtoClass || !class_exists($dtoClass)) {
            return [];
        }

        try {
            $dto = $this->serializer->deserialize(
                $request->getContent(),
                $dtoClass,
                'json'
            );
        } catch (\Exception $e) {
            throw new BadRequestHttpException('request.invalid_json');
        }

        $errors = $this->validator->validate($dto);

        if (count($errors) > 0) {

            $validationErrors = [];

            foreach ($errors as $error) {
                $validationErrors[] = [
                    'field' => $error->getPropertyPath(),
                    'message' => $error->getMessage()
                ];
            }

            // 🔥 clave i18n + estructura limpia
            throw new BadRequestHttpException(
                json_encode([
                    'code' => 400,
                    'message' => 'validation.error',
                    'errors' => $validationErrors
                ])
            );
        }

        yield $dto;
    }
}