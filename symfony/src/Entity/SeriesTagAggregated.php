<?php

/** Relaciona una serie con las etiquetas agregadas utilizadas por las búsquedas del catálogo. */

namespace App\Entity;

use App\Repository\SeriesTagAggregatedRepository;
use Doctrine\Common\Collections\ArrayCollection;
use Doctrine\Common\Collections\Collection;
use Doctrine\ORM\Mapping as ORM;

#[ORM\Entity]
#[ORM\Table(name: 'series_tag_aggregated')]
class SeriesTagAggregated
{
    #[ORM\Id]
    #[ORM\ManyToOne(targetEntity: Series::class, inversedBy: 'aggregatedTags')]
    #[ORM\JoinColumn(name: 'series_id', referencedColumnName: 'id', onDelete: 'CASCADE')]
    private Series $series;

    #[ORM\Id]
    #[ORM\ManyToOne(targetEntity: Tag::class)]
    #[ORM\JoinColumn(name: 'tag_id', referencedColumnName: 'id', onDelete: 'CASCADE')]
    private Tag $tag;

    public function __construct(Series $series, Tag $tag)
    {
        $this->series = $series;
        $this->tag = $tag;
    }

    public function getSeries(): Series
    {
        return $this->series;
    }

    public function getTag(): Tag
    {
        return $this->tag;
    }
}
