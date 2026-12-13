<?php

namespace App\Service;

/**
 * Clase encargada de mapear los datos recibidos en una solicitud HTTP a un objeto DTO (Data Transfer Object) correspondiente.
 * El metodo map recibe un array de datos y el nombre de la clase DTO a la que se desea mapear, crea una instancia de la clase DTO
 * y asigna los valores del array a las propiedades del DTO si existen, luego devuelve el objeto DTO con los datos mapeados.
 */

class DTOMapper
{
    /** Metodo que mapea un array de datos a un objeto DTO, recibe un array de datos y el nombre de la clase DTO a la que se desea mapear,
     * crea una instancia de la clase DTO y asigna los valores del array a las propiedades del DTO si existen, luego devuelve el objeto DTO con los datos mapeados.
     * @param array $data
     * @param string $dtoClass
     * @return object
     */
    public function map(array $data, string $dtoClass)
    {
        $dto = new $dtoClass();

        foreach($data as $key => $value){
            if(property_exists($dto, $key)){
                $dto->$key = $value;
            }
        }

        return $dto;
    }
}