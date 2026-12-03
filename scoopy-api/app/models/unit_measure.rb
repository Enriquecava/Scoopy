class UnitMeasure < ApplicationRecord
  include NamedCatalog

  NORMALIZATION_DIMENSIONS = %w[mass volume count].freeze

  has_many :product_presentations, dependent: :restrict_with_error

  before_validation do
    self.normalization_dimension = normalization_dimension.to_s.strip.presence
    self.normalized_unit = normalized_unit.to_s.strip.presence
  end

  validates :normalization_dimension, inclusion: { in: NORMALIZATION_DIMENSIONS }, allow_nil: true
  validates :normalization_factor, numericality: { greater_than: 0 }, allow_nil: true
  validates :normalized_unit, presence: true, if: :normalization_configured?
  validate :normalization_configuration_is_complete
  validate :normalized_unit_matches_dimension

  def normalization_configured?
    normalization_dimension.present? || normalization_factor.present? || normalized_unit.present?
  end

  private

  def normalization_configuration_is_complete
    values = [ normalization_dimension, normalization_factor, normalized_unit ]
    return if values.all?(&:blank?) || values.all?(&:present?)

    errors.add(:base, "normalization dimension, factor and normalized unit must be configured together")
  end

  def normalized_unit_matches_dimension
    expected_unit = { "mass" => "kg", "volume" => "L" }[normalization_dimension]
    return if expected_unit.nil? || normalized_unit == expected_unit

    errors.add(:normalized_unit, "must be #{expected_unit} for #{normalization_dimension}")
  end
end
