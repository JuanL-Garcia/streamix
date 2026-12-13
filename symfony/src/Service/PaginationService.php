<?php

namespace App\Service;

use Doctrine\ORM\QueryBuilder;
use Doctrine\ORM\Tools\Pagination\Paginator;
//use Doctrine\Common\Collections\ArrayCollection;


/**
 * Servicio para manejar la paginación de resultados de consultas DQL.
 * Permite obtener un subconjunto de resultados basado en la página y el límite especificados,
 * así como el total de resultados y el número total de páginas.
 **/
class PaginationService
{
    public function __construct()
    {
    }
    
    /**
     * Pagina los resultados de una consulta DQL.
     *
     * @param QueryBuilder $queryBuilder El QueryBuilder con la consulta DQL a paginar.
     * @param int $page El número de página a obtener (1 por defecto).
     * @param int $limit El número de resultados por página (10 por defecto).
     * @return array Un array con los datos paginados y la información de paginación.
     **/
    public function paginate(QueryBuilder $queryBuilder, int $page = 1, int $limit = 10): array
    {
        $page = max(1, $page);
        $limit = max(1, $limit);
        $offset = ($page - 1) * $limit;

        //Trabajar sobre una copia para no modificar el queryBuilder original
        $paginatedQueryBuilder = clone $queryBuilder;

        $query = $paginatedQueryBuilder
                 ->setFirstResult($offset)
                 ->setMaxResults($limit)
                 ->getQuery();
        
        $paginator = new Paginator($query, fetchJoinCollection: false);

        //permite contar las consultas que utilizan GROUP BY y HAVING correctamente
        $paginator->setUseOutputWalkers(true);

        $total = count($paginator);

        $data = iterator_to_array($paginator->getIterator(), false);

        return [
            'data'       => $data,
            'pagination' => [
                'page'   => $page,
                'limit'  => $limit,
                'total'  => $total,
                'pages'  => (int) ceil($total / $limit),
            ],
        ];

        /*
         * Código alternativo para contar resultados con GROUP BY y HAVING, pero que no funciona correctamente con parámetros de tipo ArrayCollection (como en el caso de tagCount).
         * Por eso se ha optado por usar Paginator de Doctrine.
         * 
        $rootAlias = $queryBuilder->getRootAliases()[0];

        // Clonar query
        $countQueryBuilder = clone $queryBuilder;

        // Limpiar partes problemáticas
        $countQueryBuilder
            ->resetDQLPart('select')
            ->resetDQLPart('orderBy')
            ->resetDQLPart('groupBy')
            ->resetDQLPart('having');

        // 🔥 limpiar parámetros correctamente
        $countQueryBuilder->setParameters(new ArrayCollection());

        // 🔥 reinyectar parámetros válidos (excepto tagCount)
        foreach ($queryBuilder->getParameters() as $param) {
            if ($param->getName() !== 'tagCount') {
                $countQueryBuilder->setParameter($param->getName(), $param->getValue());
            }
        }

        // COUNT correcto
        $countQueryBuilder->select("COUNT(DISTINCT $rootAlias.id)");

        $total = (int) $countQueryBuilder
            ->getQuery()
            ->getSingleScalarResult();

        // Datos paginados
        $data = $queryBuilder
            ->setFirstResult($offset)
            ->setMaxResults($limit)
            ->getQuery()
            ->getResult();

        return [
            'data' => $data,
            'pagination' => [
                'page'  => $page,
                'limit' => $limit,
                'total' => $total,
                'pages' => $limit > 0 ? (int) ceil($total / $limit) : 1
            ]
        ];
        */
    }
}