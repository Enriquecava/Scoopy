class CatalogsController < ApplicationController
  before_action :authenticate_user!
  before_action :require_admin!, except: :index

  def index
    records = catalog.order(:name)
    if params[:catalog] == "categories"
      product_counts = Category.left_joins(:products).group(:id).count("products.id")
      render json: records.map { |record| catalog_payload(record).merge(product_count: product_counts.fetch(record.id, 0)) }
    else
      render json: records.map { |record| catalog_payload(record) }
    end
  end

  def create
    record = catalog.create!(catalog_params)
    render json: catalog_payload(record), status: :created
  rescue ActiveRecord::RecordInvalid => e
    render_catalog_error(e.record)
  rescue ActiveRecord::RecordNotUnique
    render json: { error: "duplicate_name" }, status: :conflict
  end

  def update
    record = catalog.find(params[:id])
    record.update!(catalog_params)
    render json: catalog_payload(record)
  rescue ActiveRecord::RecordInvalid => e
    render_catalog_error(e.record)
  rescue ActiveRecord::RecordNotUnique
    render json: { error: "duplicate_name" }, status: :conflict
  end

  def destroy
    record = catalog.find(params[:id])
    if record.destroy
      head :no_content
    else
      render json: { error: "in_use", details: record.errors.full_messages }, status: :conflict
    end
  rescue ActiveRecord::InvalidForeignKey
    render json: { error: "in_use" }, status: :conflict
  end

  private

  def catalog
    { "brands" => Brand, "categories" => Category, "unit_measures" => UnitMeasure }.fetch(params[:catalog])
  end

  def catalog_params
    permitted = [ :name ]
    if params[:catalog] == "unit_measures"
      permitted += [ :normalization_dimension, :normalization_factor, :normalized_unit ]
    end
    attributes = params.permit(*permitted)
    attributes.require(:name) if action_name == "create" || params[:catalog] != "unit_measures"
    attributes
  end

  def catalog_payload(record)
    fields = [ :id, :name ]
    if record.is_a?(UnitMeasure)
      fields += [ :normalization_dimension, :normalization_factor, :normalized_unit ]
    end
    record.as_json(only: fields)
  end

  def render_catalog_error(record)
    if record.errors.of_kind?(:name, :taken)
      render json: { error: "duplicate_name" }, status: :conflict
    else
      render json: { errors: record.errors.full_messages }, status: :unprocessable_content
    end
  end
end
